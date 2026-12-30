import { createHash } from 'node:crypto'
import { MESSAGE_SOURCES, sourceListSql } from '#shared/utils/eventSources'
import { addDaysStr, kstToMs, normalizeKstTimestamp } from '#shared/utils/date'
import { findSameVisit, parseTraceJsonl, parseTraceKey, traceActivityType, type TimeSpan, type TraceEntry } from '#shared/utils/trace'
import type { WaylogDb, WaylogQueryRunner } from './db'
import { TRACE_ID_PREFIX, isTraceEventSql } from './dataScopeRules'
import { writeJournalFilesInBackground } from './journalStorage'
import { markEventsApplied, updateJournalContent } from './journalStore'
import { renameEventLine, type JournalSyncEvent } from './journalSync'
import { insertPhotoStatement } from './photoStorage'
import { getS3ObjectText, inferImageContentTypeFromKey, listS3Objects } from './s3Client'
import { fileFingerprint, getDeletedEventIds, getProcessedFiles, markFilesProcessed, requireUserStorage } from './userStorage'
import { reflectVisitToJournal } from './visitReflect'

/** 한 번에 쓰는 시간 (Vercel 실행 시간). 남은 파일은 다음 호출 때 이어서 */
const TIME_BUDGET_MS = 20 * 1000
const REFLECT_MINUTES = 15

/** 그날 앱이 붙인 것. 메시지 · 사진이 동선보다 늦게 들어와도 다시 붙일 수 있게 남겨 둠 */
interface TraceLinks {
  /** 메시지 기록 id → 방문 id */
  messages: Record<string, string>
  photos: { key: string, eventId: string, name: string, takenAt: string | null }[]
}

export interface TraceSyncResult {
  success: true
  changedFiles: number
  remainingFiles: number
  visitCount: number
  linkedCount: number
  badFiles: string[]
}

interface VisitRow {
  id: string
  timestamp: string
  title: string
  custom_title: string | null
  metadata_json: string | null
  is_applied: number
}

interface VisitMeta {
  activityType?: string
  endTime?: string
  durationMinutes?: number
}

/** 앱의 id 는 사용자끼리 겹칠 수 있어 사용자와 함께 묶음 */
export const traceEventId = (userId: string, appId: string) =>
  `${TRACE_ID_PREFIX}${createHash('sha256').update(`${userId}:${appId}`).digest('hex').slice(0, 24)}`

function parseMeta(raw: string | null): VisitMeta {
  try {
    return JSON.parse(raw || '{}') || {}
  } catch {
    return {}
  }
}

function spanOf(id: string, timestamp: string, meta: VisitMeta): TimeSpan {
  const startMs = kstToMs(timestamp)
  const endMs = meta.endTime ? kstToMs(meta.endTime) : startMs + (meta.durationMinutes || 0) * 60000
  return { id, startMs, endMs: Math.max(startMs, endMs || 0) }
}

function toRow(entry: TraceEntry, userId: string) {
  const timestamp = normalizeKstTimestamp(entry.start) || entry.start
  const endTime = entry.end ? normalizeKstTimestamp(entry.end) || entry.end : undefined
  const isMove = entry.type === 'move'
  const meta: Record<string, unknown> = {
    startTime: timestamp,
    endTime,
    durationMinutes: entry.minutes ?? undefined,
    ...(isMove
      ? {
          activityType: traceActivityType(entry.activity),
          distanceMeters: entry.distance ?? undefined,
          startLocation: { lat: entry.lat, lng: entry.lng },
          endLocation: { lat: entry.endLat, lng: entry.endLng }
        }
      : { semanticType: 'VISIT' })
  }
  return {
    id: traceEventId(userId, entry.id),
    isMove,
    timestamp,
    minutes: entry.minutes || 0,
    // 장소에 직접 남긴 메모도 장소로는 방문. 메모 글은 메시지로 따로 들어옴
    source: entry.source === 'google' ? 'google' : 'gps_tracker',
    title: entry.name || (isMove ? '이동' : '방문 장소'),
    description: entry.address,
    entry,
    metaJson: JSON.stringify(meta)
  }
}

/** 앱이 동선을 정한 날 */
export async function loadTraceDates(db: Pick<WaylogQueryRunner, 'all'>, userId: string): Promise<Set<string>> {
  const rows = await db.all<{ journal_date: string }>('SELECT DISTINCT journal_date FROM trace_days WHERE user_id = ?', [userId])
  return new Set(rows.map(r => r.journal_date))
}

/**
 * 하루치 동선 파일로 그날 방문 · 이동을 바꿈
 * - 웹이 GPS · 구글로 만든 그날 방문은 지우지 않고 조회에서만 빠짐 (eventScopeCondition)
 * - 빠지는 방문에 있던 일기 반영 · 사진 · 직접 연결은 같은 시간대의 앱 방문으로 옮김
 */
async function importTraceDay(
  db: WaylogDb,
  userId: string,
  day: { date: string, device: string, entries: TraceEntry[], deletedIds: Set<string> }
): Promise<{ visits: number, journalUsers: string[] }> {
  const { date, device, deletedIds } = day
  const rows = day.entries.map(entry => toRow(entry, userId)).filter(row => !deletedIds.has(row.id))
  const visits = rows.filter(row => !row.isMove)
  const newIds = new Set(rows.map(row => row.id))

  return db.transaction(async (tx) => {
    const seenDay = await tx.get('SELECT 1 FROM trace_days WHERE user_id = ? AND journal_date = ?', [userId, date])
    const before = await tx.all<VisitRow>(
      `SELECT id, timestamp, title, custom_title, metadata_json, is_applied FROM timeline_events
       WHERE user_id = ? AND journal_date = ? AND source IN ('gps_tracker', 'google') AND category = 'location'
         AND (${isTraceEventSql('timeline_events')} AND device_id = ?${seenDay ? '' : ` OR NOT ${isTraceEventSql('timeline_events')}`})`,
      [userId, date, device]
    )
    const kept = new Map(before.filter(row => newIds.has(row.id)).map(row => [row.id, row]))
    const replaced = before.filter(row => !newIds.has(row.id))

    for (const row of rows) {
      const { entry } = row
      await tx.run(
        `INSERT INTO timeline_events (
           id, user_id, device_id, journal_date, timestamp, source, category, title, description, lat, lng, metadata_json, place_uid, place_link
         ) VALUES (?, ?, ?, ?, ?, ?, 'location', ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           device_id = excluded.device_id, journal_date = excluded.journal_date, timestamp = excluded.timestamp, source = excluded.source,
           title = excluded.title, description = excluded.description, lat = excluded.lat, lng = excluded.lng,
           metadata_json = excluded.metadata_json, place_uid = excluded.place_uid, place_link = excluded.place_link`,
        [
          row.id, userId, device, date, row.timestamp, row.source, row.title, row.description, entry.lat, entry.lng,
          row.metaJson, entry.placeUid, entry.placeUid ? 'auto' : null
        ]
      )
    }

    const journalUsers = new Set<string>()
    const renameInJournal = async (journalUserId: string, from: JournalSyncEvent, to: JournalSyncEvent) => {
      if (await updateJournalContent(tx, journalUserId, date, content => renameEventLine(content, from, to))) journalUsers.add(journalUserId)
    }
    const asLine = (row: { id: string, timestamp: string, title: string, custom_title?: string | null }): JournalSyncEvent =>
      ({ id: row.id, timestamp: row.timestamp, title: row.title, custom_title: row.custom_title, category: 'location' })

    // 이름 · 시각만 바뀐 방문은 일기의 제목 줄도 맞춤
    for (const row of visits) {
      const old = kept.get(row.id)
      if (!old || (old.title === row.title && old.timestamp === row.timestamp)) continue
      for (const reader of await loadReaders(tx, userId, old)) await renameInJournal(reader, asLine(old), asLine({ ...row, custom_title: old.custom_title }))
    }

    const spans = visits.map(row => spanOf(row.id, row.timestamp, parseMeta(row.metaJson)))
    const visitById = new Map(visits.map(row => [row.id, row]))
    /** 웹에서 이미 본 방문: 자동 반영을 다시 하지 않음 (사용자가 일기에서 뺀 것일 수 있음) */
    const known = new Set(kept.keys())
    for (const old of replaced) {
      const meta = parseMeta(old.metadata_json)
      const isTrace = old.id.startsWith(TRACE_ID_PREFIX)
      const nextId = meta.activityType ? null : findSameVisit(spanOf(old.id, old.timestamp, meta), spans)
      const next = nextId ? visitById.get(nextId)! : null
      const readers = await loadReaders(tx, userId, old)
      if (next) {
        known.add(next.id)
        for (const reader of readers) {
          await markEventsApplied(tx, reader, [{ id: next.id, journal_date: date }])
          await renameInJournal(reader, asLine(old), asLine(next))
        }
        // 앱이 같은 방문의 id 를 바꾼 것이면 웹에서 붙인 이름을 이어 줌
        if (isTrace && old.custom_title) {
          await tx.run('UPDATE timeline_events SET custom_title = ? WHERE id = ? AND custom_title IS NULL', [old.custom_title, next.id])
        }
        await tx.run('UPDATE timeline_events SET node_event_id = ? WHERE node_event_id = ? AND node_link_source = \'manual\'', [next.id, old.id])
      }
      await tx.run('UPDATE event_photos SET event_id = ? WHERE event_id = ?', [nextId, old.id])
      if (next || isTrace) {
        await tx.run('DELETE FROM journal_applied_events WHERE event_id = ?', [old.id])
      }
      if (isTrace) {
        await tx.run('UPDATE timeline_events SET node_event_id = NULL, node_link_source = NULL WHERE node_event_id = ?', [old.id])
        await tx.run('DELETE FROM timeline_events WHERE id = ?', [old.id])
      }
    }

    const links: TraceLinks = { messages: {}, photos: [] }
    for (const row of visits) {
      for (const id of row.entry.messages) links.messages[`memo_${id}`] = row.id
      for (const photo of row.entry.photos) links.photos.push({ ...photo, eventId: row.id })
    }
    await tx.run(
      `INSERT INTO trace_days (user_id, journal_date, device_id, links_json) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, journal_date, device_id) DO UPDATE SET links_json = excluded.links_json`,
      [userId, date, device, JSON.stringify(links)]
    )
    await linkTraceItems(tx, userId, [date])

    // 15분 이상 머문 새 방문은 전처럼 일기에 넣음. 웹에 방문이 이미 있던 날을 처음 바꿀 때는 쓴 일기를 건드리지 않음
    if (seenDay || !before.some(row => !row.id.startsWith(TRACE_ID_PREFIX))) {
      for (const row of visits) {
        if (row.minutes < REFLECT_MINUTES) continue
        const old = kept.get(row.id)
        if (old ? (parseMeta(old.metadata_json).durationMinutes || 0) >= REFLECT_MINUTES : known.has(row.id)) continue
        const added = await reflectVisitToJournal(tx, {
          id: row.id, userId, date, timestamp: row.timestamp, title: row.title, customTitle: old?.custom_title, description: row.description
        })
        if (added) journalUsers.add(userId)
      }
    }
    return { visits: visits.length, journalUsers: [...journalUsers] }
  })
}

/** 이 방문을 자기 일기에 넣은 사람 */
async function loadReaders(tx: WaylogQueryRunner, ownerId: string, row: VisitRow): Promise<string[]> {
  const readers = await tx.all<{ user_id: string }>('SELECT user_id FROM journal_applied_events WHERE event_id = ?', [row.id])
  return [...new Set([...readers.map(r => r.user_id), ...(row.is_applied === 1 ? [ownerId] : [])])]
}

/**
 * 앱이 정한 대로 메시지 · 사진을 방문에 붙이고, 앱이 뺀 것은 뗌
 * - 사용자가 웹에서 직접 정한 것(node_link_source = 'manual', manual_photos)은 그대로
 * - 동선 파일이 없는 날은 건드리지 않음
 * @returns 바뀐 메시지 · 사진 수
 */
export async function linkTraceItems(db: Pick<WaylogQueryRunner, 'all' | 'run'>, userId: string, dates: Iterable<string>): Promise<number> {
  let changed = 0
  for (const date of new Set(dates)) {
    // 자정을 넘긴 방문에 붙은 메시지까지 보도록 앞뒤 날을 함께 봄
    const days = await db.all<{ journal_date: string, links_json: string }>(
      'SELECT journal_date, links_json FROM trace_days WHERE user_id = ? AND journal_date BETWEEN ? AND ?',
      [userId, addDaysStr(date, -1), addDaysStr(date, 1)]
    )
    if (!days.some(d => d.journal_date === date)) continue
    // 웹에서 지운 방문에는 붙이지 않음
    const visitIds = new Set((await db.all<{ id: string }>(
      `SELECT id FROM timeline_events WHERE user_id = ? AND journal_date BETWEEN ? AND ? AND ${isTraceEventSql('timeline_events')}`,
      [userId, addDaysStr(date, -1), addDaysStr(date, 1)]
    )).map(row => row.id))
    const messages = new Map<string, string>()
    const photos = new Map<string, TraceLinks['photos'][number]>()
    for (const day of days) {
      const links = JSON.parse(day.links_json) as TraceLinks
      for (const [id, eventId] of Object.entries(links.messages)) if (visitIds.has(eventId)) messages.set(id, eventId)
      if (day.journal_date === date) for (const photo of links.photos) if (visitIds.has(photo.eventId)) photos.set(photo.key, photo)
    }

    const items = await db.all<{ id: string, journal_date: string, node_event_id: string | null, node_link_source: string | null }>(
      `SELECT id, journal_date, node_event_id, node_link_source FROM timeline_events
       WHERE user_id = ? AND journal_date BETWEEN ? AND ? AND source IN ${sourceListSql(MESSAGE_SOURCES)}
         AND COALESCE(node_link_source, '') <> 'manual'`,
      [userId, addDaysStr(date, -1), addDaysStr(date, 1)]
    )
    for (const item of items) {
      const want = messages.get(item.id) || null
      if (!want && (item.journal_date !== date || !item.node_event_id)) continue
      if (want === item.node_event_id && item.node_link_source === 'app') continue
      await db.run('UPDATE timeline_events SET node_event_id = ?, node_link_source = ? WHERE id = ?', [want, want ? 'app' : null, item.id])
      changed++
    }

    changed += await linkTracePhotos(db, userId, date, photos)
  }
  return changed
}

async function linkTracePhotos(
  db: Pick<WaylogQueryRunner, 'all' | 'run'>,
  userId: string,
  date: string,
  photos: Map<string, TraceLinks['photos'][number]>
): Promise<number> {
  const keys = [...photos.keys()]
  const manual = new Set((await db.all<{ file_path: string }>('SELECT file_path FROM manual_photos WHERE user_id = ?', [userId])).map(r => r.file_path))
  const existing: { id: string, file_path: string, event_id: string | null, category: string | null }[] = []
  for (let i = 0; i < keys.length; i += 400) {
    const chunk = keys.slice(i, i + 400)
    existing.push(...await db.all<typeof existing[number]>(
      `SELECT p.id, p.file_path, p.event_id, e.category FROM event_photos p LEFT JOIN timeline_events e ON e.id = p.event_id
       WHERE p.user_id = ? AND p.file_path IN (${chunk.map(() => '?').join(',')})`,
      [userId, ...chunk]
    ))
  }
  const rowsByKey = new Map<string, typeof existing>()
  for (const row of existing) rowsByKey.set(row.file_path, [...(rowsByKey.get(row.file_path) || []), row])

  let changed = 0
  for (const [key, photo] of photos) {
    if (manual.has(key)) continue
    const rows = rowsByKey.get(key) || []
    if (rows.length === 0) {
      const statement = insertPhotoStatement({
        id: createHash('sha256').update(`${userId}:${key}`).digest('hex').slice(0, 32),
        userId,
        eventId: photo.eventId,
        journalDate: date,
        filePath: key,
        originalName: (photo.name || key.split('/').pop() || 'photo.jpg').slice(0, 255),
        mimeType: inferImageContentTypeFromKey(key) || 'image/jpeg',
        fileSize: 0,
        lat: null,
        lng: null,
        takenAt: normalizeKstTimestamp(photo.takenAt),
        storageType: 's3_ref'
      })
      await db.run(statement.sql, statement.args)
      changed++
      continue
    }
    // 메시지에 첨부된 사진은 메시지와 함께 보이므로 옮기지 않음
    const movable = rows.find(row => !row.event_id || row.category === 'location')
    if (!movable || movable.event_id === photo.eventId) continue
    await db.run('UPDATE event_photos SET event_id = ?, journal_date = ? WHERE id = ?', [photo.eventId, date, movable.id])
    changed++
  }

  // 웹이 예전에 추측해서 붙인 사진 · 앱에서 뺀 사진. 웹에서 올린 사진(s3)은 앱이 모르므로 그대로 둠
  const attached = await db.all<{ id: string, file_path: string }>(
    `SELECT p.id, p.file_path FROM event_photos p JOIN timeline_events e ON e.id = p.event_id
     WHERE p.user_id = ? AND e.journal_date = ? AND e.user_id = ? AND ${isTraceEventSql('e')} AND p.storage_type = 's3_ref'`,
    [userId, date, userId]
  )
  for (const row of attached) {
    if (photos.has(row.file_path) || manual.has(row.file_path)) continue
    await db.run('UPDATE event_photos SET event_id = NULL WHERE id = ?', [row.id])
    changed++
  }
  return changed
}

/** 저장소 trace/ 에서 새로 바뀐 하루치 동선을 읽어 반영 (date: 그날 파일을 다시, all: 모두 다시) */
export async function syncTraceFromStorage(db: WaylogDb, userId: string, options: { date?: string, all?: boolean } = {}): Promise<TraceSyncResult> {
  const storage = await requireUserStorage(db, userId)
  const { objects } = await listS3Objects(storage.s3, storage.traceFolder, { maxObjects: 10000 })
  const processed = options.all || options.date ? new Map<string, string>() : await getProcessedFiles(db, userId, 'trace')
  const changed = objects
    .flatMap((obj) => {
      const file = parseTraceKey(obj.key)
      return file && (!options.date || file.date === options.date) && processed.get(obj.key) !== fileFingerprint(obj) ? [{ obj, ...file }] : []
    })
    // 최근 날부터
    .sort((a, b) => b.date.localeCompare(a.date))
  const deadline = Date.now() + TIME_BUDGET_MS
  const deletedIds = changed.length ? await getDeletedEventIds(db, userId) : new Set<string>()

  let visitCount = 0
  let linkedCount = 0
  let doneFiles = 0
  const badFiles: string[] = []
  const journalDates = new Map<string, Set<string>>()
  for (const file of changed) {
    if (Date.now() > deadline) break
    doneFiles++
    try {
      const entries = parseTraceJsonl((await getS3ObjectText(storage.s3, file.obj.key)).text)
      for (const entry of entries) entry.photos = entry.photos.filter(p => p.key.startsWith(storage.rootFolder))
      const res = await importTraceDay(db, userId, { ...file, entries, deletedIds })
      visitCount += res.visits
      linkedCount += entries.reduce((sum, entry) => sum + entry.messages.length + entry.photos.length, 0)
      for (const id of res.journalUsers) journalDates.set(id, (journalDates.get(id) || new Set()).add(file.date))
      await markFilesProcessed(db, userId, 'trace', [{ key: file.obj.key, etag: fileFingerprint(file.obj), size: file.obj.size }])
    } catch (err: unknown) {
      badFiles.push(file.obj.key)
      console.warn(`[trace storage] ${file.obj.key} 반영 실패:`, getErrorMessage(err))
    }
  }
  for (const [id, dates] of journalDates) await writeJournalFilesInBackground(db, id, [...dates])
  return { success: true, changedFiles: doneFiles - badFiles.length, remainingFiles: changed.length - doneFiles, visitCount, linkedCount, badFiles }
}

/** 메시지를 새로 가져온 뒤: 먼저 들어와 있던 동선의 연결을 붙임 */
export async function relinkTraceDates(db: WaylogDb, userId: string, dates: Iterable<string>): Promise<void> {
  const around = [...dates].flatMap(date => [addDaysStr(date, -1), date])
  await linkTraceItems(db, userId, around)
}

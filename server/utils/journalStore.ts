import type { Journal } from '#shared/types/domain'
import type { WaylogQueryRunner } from './db'

/**
 * 일기는 사용자별 개인 전용 항목 — `user_journals (user_id, date)` 에 저장하며 공유하지 않는다.
 */
export type JournalFields = Pick<Journal, 'title' | 'content' | 'tags'>

const DEFAULT_FIELDS: JournalFields = { title: '', content: '', tags: '' }
const FIELD_KEYS = Object.keys(DEFAULT_FIELDS) as (keyof JournalFields)[]

/** 본인 일기 1건 */
export function getJournal(db: WaylogQueryRunner, userId: string, date: string): Promise<Journal | undefined> {
  return db.get<Journal>('SELECT * FROM user_journals WHERE user_id = ? AND date = ?', [userId, date])
}

/** 본인 일기의 날짜 · 제목 · 쓴 내용이 있는지 (집계용. 본문은 읽지 않음) */
export async function listJournalSummaries(db: Pick<WaylogQueryRunner, 'all'>, userId: string) {
  const rows = await db.all<{ date: string, title: string | null, has_content: number }>(
    `SELECT date, title, TRIM(COALESCE(content, ''), ' ' || char(9, 10, 13)) <> '' AS has_content
     FROM user_journals WHERE user_id = ? ORDER BY date DESC`,
    [userId]
  )
  return rows.map(row => ({ date: row.date, title: row.title || '', hasContent: Boolean(row.has_content) }))
}

/** 본인 일기 목록 (내보내기용, 날짜 내림차순) */
export function listJournals(db: WaylogQueryRunner, userId: string): Promise<Journal[]> {
  return db.all<Journal>('SELECT * FROM user_journals WHERE user_id = ? ORDER BY date DESC', [userId])
}

/**
 * 본인 일기 저장 (지정 필드만 갱신, 없으면 생성)
 */
export async function saveJournal(
  db: WaylogQueryRunner,
  userId: string,
  date: string,
  fields: Partial<JournalFields>
): Promise<void> {
  const base = { ...DEFAULT_FIELDS, ...pickFields(await getJournal(db, userId, date)) }
  const now = Date.now()
  const row = { ...base, ...pickFields(fields) }
  await db.run(
    `INSERT INTO user_journals (user_id, date, title, content, tags, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, date) DO UPDATE SET
       title = excluded.title,
       content = excluded.content,
       tags = excluded.tags,
       updated_at = excluded.updated_at`,
    [userId, date, row.title, row.content, row.tags, now, now]
  )
}

function pickFields(src: Partial<Journal> | undefined): Partial<JournalFields> {
  const out: Partial<JournalFields> = {}
  if (!src) return out
  for (const k of FIELD_KEYS) {
    const v = src[k]
    if (v !== undefined && v !== null) out[k] = String(v)
  }
  return out
}

/**
 * 본인 일기 본문 변환 (변경이 있을 때만 저장)
 * - mutate 가 null 을 반환하면 저장하지 않음
 * - createIfMissing 이면 일기가 없을 때 defaultTitle 로 새로 만듦
 */
export async function updateJournalContent(
  db: WaylogQueryRunner,
  userId: string,
  date: string,
  mutate: (content: string) => string | null,
  options: { createIfMissing?: boolean, defaultTitle?: string } = {}
): Promise<boolean> {
  const existing = await getJournal(db, userId, date)
  if (!existing && !options.createIfMissing) return false

  const current = existing?.content || ''
  const next = mutate(current)
  if (next === null || (existing && next === current)) return false

  await saveJournal(db, userId, date, existing
    ? { content: next }
    : { content: next, title: options.defaultTitle || '' })
  return true
}

/* ---------------- 일기 반영 상태 (사용자별) ---------------- */

/** 그날 내 일기에 반영한 장소 */
export function loadAppliedPlaces(db: Pick<WaylogQueryRunner, 'all'>, userId: string, date: string) {
  return db.all<{ id: string, timestamp: string, category: string, title: string, custom_title: string | null }>(
    `SELECT id, timestamp, category, title, custom_title FROM timeline_events
     WHERE journal_date = ? AND category = 'location'
       AND (id IN (SELECT event_id FROM journal_applied_events WHERE user_id = ?) OR (user_id = ? AND is_applied = 1))
     ORDER BY timestamp ASC`,
    [date, userId, userId]
  )
}

/** 이벤트를 본인 일기에 반영됨으로 기록 */
export async function markEventsApplied(
  db: WaylogQueryRunner,
  userId: string,
  events: { id: string, journal_date: string }[]
): Promise<void> {
  for (const ev of events) {
    await db.run(
      'INSERT OR IGNORE INTO journal_applied_events (user_id, event_id, journal_date) VALUES (?, ?, ?)',
      [userId, ev.id, ev.journal_date]
    )
  }
}

/** 본인 일기 반영 기록 해제 (본인 기록이면 timeline_events.is_applied 도 함께 해제) */
export async function unmarkEventsApplied(db: WaylogQueryRunner, userId: string, eventIds: string[]): Promise<void> {
  for (let i = 0; i < eventIds.length; i += 400) {
    const chunk = eventIds.slice(i, i + 400)
    const ph = chunk.map(() => '?').join(',')
    await db.run(`DELETE FROM journal_applied_events WHERE user_id = ? AND event_id IN (${ph})`, [userId, ...chunk])
    await db.run(
      `UPDATE timeline_events SET is_applied = 0
       WHERE id IN (${ph}) AND user_id = ?`,
      [...chunk, userId]
    )
  }
}

/**
 * 조회 결과의 is_applied 를 요청 사용자 기준으로 다시 계산
 * - journal_applied_events 에 본인 기록이 있으면 1
 * - timeline_events.is_applied = 1 은 그 기록의 소유자에게만 유효
 */
export async function applyViewerAppliedState<T extends { id: string, user_id?: string | null, is_applied?: number | null }>(
  db: WaylogQueryRunner,
  userId: string,
  rows: T[]
): Promise<T[]> {
  if (rows.length === 0) return rows
  const applied = new Set<string>()
  const ids = rows.map(r => r.id)
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400)
    const found = await db.all<{ event_id: string }>(
      `SELECT event_id FROM journal_applied_events WHERE user_id = ? AND event_id IN (${chunk.map(() => '?').join(',')})`,
      [userId, ...chunk]
    )
    for (const f of found) applied.add(f.event_id)
  }
  for (const row of rows) {
    const ownsEvent = row.user_id === userId
    row.is_applied = applied.has(row.id) || (ownsEvent && row.is_applied === 1) ? 1 : 0
  }
  return rows
}

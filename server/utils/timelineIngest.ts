import type { H3Event } from 'h3'
import {
  generateTimelineEventId,
  type ParsedTimelineEntry
} from '#shared/utils/timelineParser.mjs'
import { normalizeKstTimestamp } from '#shared/utils/date'
import type { WaylogDb } from './db'
import { getKakaoApiKey, reverseGeocode } from './geocoding'
import { findDeviceByIngestToken } from './deviceToken'
import { tryAutoLinkNodes } from './nodeLinks'

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return
  let nextIdx = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++
      await worker(items[idx]!, idx)
    }
  })
  await Promise.all(workers)
}

/**
 * 파싱된 Google Timeline 엔트리 목록을 중복 제거 + 병렬 역지오코딩 + 단일 db.batch()로 저장합니다.
 */
export async function ingestTimelineEntries(
  db: WaylogDb,
  parsedEntries: ParsedTimelineEntry[],
  options: {
    sessionUserId: string
    kakaoApiKey?: string
    skipGeocode?: boolean
  }
): Promise<{ importedCount: number, skippedCount: number }> {
  if (!parsedEntries || parsedEntries.length === 0) {
    return { importedCount: 0, skippedCount: 0 }
  }

  const skipGeocode = Boolean(options.skipGeocode)
  const sessionUserId = options.sessionUserId
  const kakaoApiKey = skipGeocode
    ? undefined
    : (options.kakaoApiKey !== undefined ? options.kakaoApiKey : await getKakaoApiKey())

  const resolvedEntries = new Array<{
    entry: ParsedTimelineEntry
    eventId: string
    title: string
    description: string
    placeUid: string | null
    timestamp: string
  }>(parsedEntries.length)

  const inFlightGeo = new Map<string, Promise<{ title: string, address: string, placeUid?: string | null } | null>>()

  const resolveCoord = (lat: number, lng: number) => {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
    let promise = inFlightGeo.get(key)
    if (!promise) {
      promise = reverseGeocode(lat, lng, kakaoApiKey, sessionUserId)
        .then(geo => (geo?.title ? geo : null))
        .catch(() => null)
      inFlightGeo.set(key, promise)
    }
    return promise
  }

  await runWithConcurrency(parsedEntries, 5, async (entry, idx) => {
    let title = entry.title
    let description = entry.description
    let placeUid: string | null = null
    const timestamp = normalizeKstTimestamp(entry.timestamp) || entry.timestamp

    if (!skipGeocode && entry.kind === 'visit' && entry.lat != null && entry.lng != null) {
      const geo = await resolveCoord(entry.lat, entry.lng)
      if (geo?.title) {
        title = geo.title
        description = geo.address || description
        placeUid = geo.placeUid || null
      }
    }

    const eventId = generateTimelineEventId('google', timestamp, title, entry.lat, entry.lng)
    resolvedEntries[idx] = {
      entry,
      eventId,
      title,
      description,
      placeUid,
      timestamp
    }
  })

  // 1회 조회로 기존 중복 ID 파악 후 신규 항목만 db.batch()로 고속 저장
  const dedupedById = new Map<string, typeof resolvedEntries[number]>()
  for (const item of resolvedEntries) {
    if (!dedupedById.has(item.eventId)) {
      dedupedById.set(item.eventId, item)
    }
  }
  const uniqueIds = Array.from(dedupedById.keys())

  const existingIds = new Set<string>()
  const ID_CHECK_CHUNK = 100
  for (let i = 0; i < uniqueIds.length; i += ID_CHECK_CHUNK) {
    const slice = uniqueIds.slice(i, i + ID_CHECK_CHUNK)
    const placeholders = slice.map(() => '?').join(',')
    const rows = await db.all<{ id: string }>(
      `SELECT id FROM timeline_events WHERE id IN (${placeholders})`,
      slice
    )
    for (const r of rows) {
      existingIds.add(r.id)
    }
  }

  const toInsert = Array.from(dedupedById.values()).filter(item => !existingIds.has(item.eventId))
  const importedCount = toInsert.length
  const skippedCount = resolvedEntries.length - importedCount

  if (toInsert.length > 0) {
    const uniqueDates = Array.from(new Set(toInsert.map(item => item.entry.journalDate)))
    const statements: { sql: string, args: SqlArg[] }[] = []

    for (const item of toInsert) {
      statements.push({
        sql: `
          INSERT OR IGNORE INTO timeline_events (id, journal_date, timestamp, source, category, title, description, lat, lng, metadata_json, user_id, place_uid, place_link)
          VALUES (?, ?, ?, 'google', 'location', ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        args: [
          item.eventId,
          item.entry.journalDate,
          item.timestamp,
          item.title,
          item.description,
          item.entry.lat,
          item.entry.lng,
          JSON.stringify(item.entry.metadata),
          sessionUserId,
          item.placeUid,
          item.placeUid ? 'auto' : null
        ]
      })
    }

    const BATCH_LIMIT = 200
    for (let i = 0; i < statements.length; i += BATCH_LIMIT) {
      await db.batch(statements.slice(i, i + BATCH_LIMIT))
    }
    // 새 방문 노드가 생긴 날짜의 메시지·카드내역을 연결
    await tryAutoLinkNodes(db, uniqueDates, 'timeline')
  }

  return { importedCount, skippedCount }
}

/**
 * 세션 또는 기기 토큰 인증 및 대상 사용자(userId/email) 확인
 * - 웹 UI 로그인 세션이 있으면 해당 로그인 사용자로 처리
 * - 토큰 인증(Automate 등): 기기 토큰(설정 > 기기 등록)으로 그 기기 소유자를 확정. 공용 토큰은 쓰지 않음
 */
export async function resolveTimelineSyncActor(
  event: H3Event,
  db: WaylogDb,
  options?: { bodyToken?: string }
): Promise<{ userId: string | null, userEmail: string | null, via: 'session' | 'token' }> {
  const query = getQuery(event)

  const session = await getAuthSession(event)
  if (session?.user?.id) {
    return {
      userId: session.user.id,
      userEmail: session.user.email || null,
      via: 'session'
    }
  }

  const authHeader = getHeader(event, 'authorization') || ''
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''
  const providedToken = String(
    options?.bodyToken || query.token || getHeader(event, 'x-waylog-token') || bearerToken || ''
  ).trim()

  if (providedToken) {
    const tokenDevice = await findDeviceByIngestToken(db, providedToken)
    const owner = tokenDevice
      ? await db.get<{ id: string, email: string | null }>('SELECT id, email FROM user WHERE id = ? LIMIT 1', [tokenDevice.user_id])
      : undefined
    if (owner) return { userId: owner.id, userEmail: owner.email, via: 'token' }
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않은 토큰입니다. 설정 > 기기 등록의 기기 토큰을 확인해주세요.'
    })
  }

  // 비로그인·무토큰 요청은 모든 환경에서 거부 (로컬 익명 모드 제거)
  throw createError({
    statusCode: 401,
    statusMessage: '로그인이 필요하거나 유효한 보안 토큰(?token=...)이 필요합니다.'
  })
}

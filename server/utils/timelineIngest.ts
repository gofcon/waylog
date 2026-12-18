import type { H3Event } from 'h3'
import {
  generateTimelineEventId,
  type ParsedTimelineEntry
} from '#shared/utils/timelineParser.mjs'
import type { WaylogDb } from './db'
import { getKakaoApiKey, reverseGeocode } from './geocoding'
import { getOptionalSession, getPrimaryAdminUserId, timingSafeTokenEqual } from './security'
import { findDeviceByIngestToken } from './deviceToken'
import { tryAutoLinkNodes } from './nodeLinks'

export const DEFAULT_TIMELINE_STORAGE_KEY = 'timeline/{userId}/latest.json'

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
    sessionUserId?: string | null
    kakaoApiKey?: string
    skipGeocode?: boolean
  } = {}
): Promise<{ importedCount: number, skippedCount: number }> {
  if (!parsedEntries || parsedEntries.length === 0) {
    return { importedCount: 0, skippedCount: 0 }
  }

  const skipGeocode = Boolean(options.skipGeocode)
  const sessionUserId = options.sessionUserId ?? null
  const kakaoApiKey = skipGeocode
    ? undefined
    : (options.kakaoApiKey !== undefined ? options.kakaoApiKey : await getKakaoApiKey())

  const resolvedEntries = new Array<{
    entry: ParsedTimelineEntry
    eventId: string
    title: string
    description: string
  }>(parsedEntries.length)

  const inFlightGeo = new Map<string, Promise<{ title: string, address: string } | null>>()

  const resolveCoord = (lat: number, lng: number) => {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
    let promise = inFlightGeo.get(key)
    if (!promise) {
      promise = reverseGeocode(lat, lng, kakaoApiKey, sessionUserId)
        .then(geo => (geo?.title ? { title: geo.title, address: geo.address } : null))
        .catch(() => null)
      inFlightGeo.set(key, promise)
    }
    return promise
  }

  await runWithConcurrency(parsedEntries, 5, async (entry, idx) => {
    let title = entry.title
    let description = entry.description

    if (!skipGeocode && entry.kind === 'visit' && entry.lat != null && entry.lng != null) {
      const geo = await resolveCoord(entry.lat, entry.lng)
      if (geo?.title) {
        title = geo.title
        description = geo.address || description
      }
    }

    const eventId = generateTimelineEventId('timeline', entry.timestamp, title, entry.lat, entry.lng)
    resolvedEntries[idx] = {
      entry,
      eventId,
      title,
      description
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

    for (const d of uniqueDates) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)',
        args: [d, '', '']
      })
    }

    for (const item of toInsert) {
      statements.push({
        sql: `
          INSERT OR IGNORE INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id)
          VALUES (?, ?, ?, 'timeline', 'location', ?, ?, null, ?, ?, ?, ?)
        `,
        args: [
          item.eventId,
          item.entry.journalDate,
          item.entry.timestamp,
          item.title,
          item.description,
          item.entry.lat,
          item.entry.lng,
          JSON.stringify(item.entry.metadata),
          sessionUserId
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
 * S3 Object Key 내 사용자 식별자 세그먼트 정규화
 */
function sanitizePathSegment(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._@-]/g, '_').replace(/\.{2,}/g, '_')
  return cleaned || 'shared'
}

/**
 * 저장소 경로 템플릿({userId}, {email})을 실제 사용자 경로로 치환합니다.
 * - 예: "timeline/{userId}/latest.json" -> "timeline/usr_123/latest.json"
 */
export function resolveTimelineStoragePath(
  rawTemplate: string,
  actor: { userId: string | null, userEmail?: string | null }
): string {
  const trimmed = (rawTemplate || DEFAULT_TIMELINE_STORAGE_KEY).trim() || DEFAULT_TIMELINE_STORAGE_KEY
  const userSeg = sanitizePathSegment(actor.userId || 'shared')
  const emailSeg = sanitizePathSegment(actor.userEmail || actor.userId || 'shared')
  return trimmed
    .replace(/\{userId\}/gi, userSeg)
    .replace(/\{email\}/gi, emailSeg)
}

/**
 * S3 Object Key 정규화 (경로 역참조 방지)
 */
export function sanitizeS3ObjectKey(rawKey: string): string {
  const cleaned = rawKey.trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (!cleaned || cleaned.includes('..')) {
    throw createError({
      statusCode: 400,
      statusMessage: '올바르지 않은 저장소 경로입니다. (예: timeline/{userId}/latest.json)'
    })
  }
  return cleaned
}

/**
 * 로컬 파일 절대 경로 여부 판별 (Windows 드라이브 경로 C:\... 또는 POSIX /...)
 */
export function isLocalFilePath(rawPath: string): boolean {
  const trimmed = rawPath.trim()
  return /^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith('/')
}

async function findUserByIdentifier(
  db: WaylogDb,
  identifier: string
): Promise<{ id: string, email: string | null } | null> {
  const trimmed = identifier.trim()
  if (!trimmed) return null
  const row = await db.get<{ id: string, email: string | null }>(
    'SELECT id, email FROM user WHERE LOWER(email) = LOWER(?) OR id = ? LIMIT 1',
    [trimmed, trimmed]
  )
  return row || null
}

/**
 * 세션 또는 Automate/웹훅 보안 토큰 인증 및 대상 사용자(userId/email) 확인
 * - 웹 UI 로그인 세션이 있으면 해당 로그인 사용자로 처리
 * - 토큰 인증(Automate 등) 시 ?user=<이메일 또는 ID>로 조직원을 정확히 매핑 (미지정 시 대표 관리자 폴백)
 */
export async function resolveTimelineSyncActor(
  event: H3Event,
  db: WaylogDb,
  options?: { bodyToken?: string, bodyUser?: string }
): Promise<{ userId: string | null, userEmail: string | null, via: 'session' | 'token' }> {
  const query = getQuery(event)
  const requestedUser = String(
    options?.bodyUser
    || query.user
    || query.email
    || query.userId
    || getHeader(event, 'x-waylog-user')
    || ''
  ).trim()

  const session = await getOptionalSession(event)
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
    // 기기 토큰: 그 기기 소유자로 확정 (user 파라미터로 다른 사람을 지정할 수 없음)
    const tokenDevice = await findDeviceByIngestToken(db, providedToken)
    if (tokenDevice) {
      const owner = await db.get<{ id: string, email: string | null }>('SELECT id, email FROM user WHERE id = ? LIMIT 1', [tokenDevice.user_id])
      if (owner) return { userId: owner.id, userEmail: owner.email, via: 'token' }
    }

    const settingRows = await db.all<{ key: string, value: string }>(
      'SELECT key, value FROM settings WHERE key IN (\'owntracks_ingest_token\', \'expense_webhook_token\')'
    )
    const validTokens = [
      process.env.OWNTRACKS_INGEST_TOKEN?.trim(),
      process.env.EXPENSE_WEBHOOK_TOKEN?.trim(),
      ...settingRows.map(r => r.value?.trim())
    ].filter((t): t is string => Boolean(t))

    const matched = validTokens.some(t => timingSafeTokenEqual(providedToken, t))
    if (!matched) {
      throw createError({
        statusCode: 401,
        statusMessage: '유효하지 않은 보안 토큰입니다. 설정 > 24시 GPS 수신 설정의 보안 토큰을 확인해주세요.'
      })
    }

    if (requestedUser) {
      const targetUser = await findUserByIdentifier(db, requestedUser)
      if (!targetUser) {
        throw createError({
          statusCode: 404,
          statusMessage: `지정한 사용자(${requestedUser})를 찾을 수 없습니다. GLog 가입 이메일 또는 사용자 ID를 확인해주세요.`
        })
      }
      return {
        userId: targetUser.id,
        userEmail: targetUser.email,
        via: 'token'
      }
    }

    const primaryAdminId = await getPrimaryAdminUserId(db)
    if (primaryAdminId === 'system') {
      return { userId: null, userEmail: null, via: 'token' }
    }
    const adminRow = await db.get<{ id: string, email: string | null }>(
      'SELECT id, email FROM user WHERE id = ? LIMIT 1',
      [primaryAdminId]
    )
    return {
      userId: adminRow?.id || primaryAdminId,
      userEmail: adminRow?.email || null,
      via: 'token'
    }
  }

  // 비로그인·무토큰 요청은 모든 환경에서 거부 (로컬 익명 모드 제거)
  throw createError({
    statusCode: 401,
    statusMessage: '로그인이 필요하거나 유효한 보안 토큰(?token=...)이 필요합니다.'
  })
}

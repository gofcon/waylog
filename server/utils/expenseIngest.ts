import type { WaylogDb } from './db'
import { parseExpensePayload, type ExpensePayloadInput, type ParsedExpenseResult } from './expenseParser'
import { tryAutoLinkNodes } from './nodeLinks'

export interface IngestExpenseResult {
  inserted: boolean
  duplicate: boolean
  /** 금액을 찾지 못해 결제로 저장하지 않음 (인증번호·광고 등 결제가 아닌 문자) */
  skipped: boolean
  id: string
  parsed: ParsedExpenseResult
  matchedLocation?: {
    eventId: string
    title: string
    lat: number
    lng: number
  } | null
}

function toEpochMs(ts: string): number {
  if (!ts) return NaN
  const normalized = ts.includes('T') ? ts : ts.replace(' ', 'T')
  return Date.parse(normalized)
}

async function findNearestVisitLocation(
  db: WaylogDb,
  dateStr: string,
  timestamp: string,
  deviceId?: string | null,
  userId?: string | null
) {
  const targetMs = toEpochMs(timestamp)
  if (!Number.isFinite(targetMs)) return null

  const rows = await db.all<{
    id: string
    title: string
    custom_title?: string | null
    timestamp: string
    lat: number
    lng: number
    user_id?: string | null
    device_id?: string | null
    metadata_json?: string | null
  }>(
    `
    SELECT id, title, custom_title, timestamp, lat, lng, user_id, device_id, metadata_json
    FROM timeline_events
    WHERE journal_date = ?
      AND source IN ('owntracks', 'timeline')
      AND category = 'location'
      AND lat IS NOT NULL AND lng IS NOT NULL
      AND lat != 0 AND lng != 0
      AND (is_hidden IS NULL OR is_hidden = 0)
  `,
    [dateStr]
  )

  const MAX_DIFF_MS = 45 * 60 * 1000
  let best: { eventId: string, title: string, lat: number, lng: number, score: number } | null = null

  for (const r of rows) {
    let meta: { activityType?: unknown, pathCount?: unknown, endTime?: string } = {}
    if (r.metadata_json) {
      try {
        meta = JSON.parse(r.metadata_json)
      } catch {
        meta = {}
      }
    }
    if (meta.activityType || meta.pathCount) continue

    const startMs = toEpochMs(r.timestamp)
    const endMs = meta.endTime ? toEpochMs(meta.endTime) : startMs
    if (!Number.isFinite(startMs)) continue

    let diffMs: number
    if (Number.isFinite(endMs) && targetMs >= startMs && targetMs <= endMs) {
      diffMs = 0
    } else {
      diffMs = Math.min(
        Math.abs(targetMs - startMs),
        Number.isFinite(endMs) ? Math.abs(targetMs - endMs) : Infinity
      )
    }

    if (diffMs > MAX_DIFF_MS) continue

    const ownerBonus
      = (userId && r.user_id === userId)
        || (deviceId && r.device_id && r.device_id.toLowerCase() === deviceId.toLowerCase())
        ? -10 * 60 * 1000
        : 0
    const score = diffMs + ownerBonus

    if (!best || score < best.score) {
      best = {
        eventId: r.id,
        title: (r.custom_title || r.title || '').trim(),
        lat: r.lat,
        lng: r.lng,
        score
      }
    }
  }

  return best
    ? { eventId: best.eventId, title: best.title, lat: best.lat, lng: best.lng }
    : null
}

export async function ingestExpenseEvent(
  db: WaylogDb,
  input: ExpensePayloadInput
): Promise<IngestExpenseResult> {
  const parsed = parseExpensePayload(input)
  if (parsed.amount <= 0) {
    return { inserted: false, duplicate: false, skipped: true, id: parsed.dedupId, parsed, matchedLocation: null }
  }

  const explicitLat = typeof input.lat === 'number' && Number.isFinite(input.lat) ? input.lat : null
  const explicitLng = typeof input.lng === 'number' && Number.isFinite(input.lng) ? input.lng : null

  const matchedLocation
    = explicitLat !== null && explicitLng !== null
      ? null
      : await findNearestVisitLocation(db, parsed.dateStr, parsed.timestamp, input.deviceId, input.userId)

  const finalLat = explicitLat ?? matchedLocation?.lat ?? null
  const finalLng = explicitLng ?? matchedLocation?.lng ?? null

  await db.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)', [
    parsed.dateStr,
    '',
    ''
  ])

  const metadata = {
    merchant: parsed.merchant,
    payMethod: parsed.payMethod,
    isCancel: parsed.isCancel,
    appName: parsed.appName,
    rawSms: parsed.rawText,
    matchedLocation: matchedLocation
      ? { eventId: matchedLocation.eventId, title: matchedLocation.title }
      : undefined
  }

  const res = await db.run(
    `
    INSERT OR IGNORE INTO timeline_events (
      id, journal_date, timestamp, source, category, title, description,
      amount, lat, lng, metadata_json, user_id, device_id
    )
    VALUES (?, ?, ?, 'card', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    [
      parsed.dedupId,
      parsed.dateStr,
      parsed.timestamp,
      parsed.category,
      parsed.title,
      parsed.description,
      parsed.amount,
      finalLat,
      finalLng,
      JSON.stringify(metadata),
      input.userId || null,
      input.deviceId || null
    ]
  )

  const inserted = res.changes > 0
  // 같은 날 방문 노드에 연결 (장소 이름 또는 체류 시간대)
  if (inserted) await tryAutoLinkNodes(db, [parsed.dateStr], 'expense')
  return {
    inserted,
    duplicate: !inserted,
    skipped: false,
    id: parsed.dedupId,
    parsed,
    matchedLocation
  }
}

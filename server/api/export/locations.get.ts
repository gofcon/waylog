import { exportLocationsQuerySchema } from '#shared/schemas/export'
import { formatExportPoints, resolveExportRange, type ExportPoint } from '#shared/utils/exportData'
import { apiError } from '../../utils/apiError'
import { getDb, type SqlArg } from '../../utils/db'
import { resolveExportUser } from '../../utils/exportKey'
import { extractPointIdentity, resolvePointOwner } from '../../utils/gpsDeviceMatch'
import type { RawLocationPoint } from '../../utils/gpsSegments'
import { getQueryWith } from '../../utils/validation'

interface DeviceRow {
  id: string
  user_id: string
  owntracks_username: string | null
  device_id: string | null
  tracker_id: string | null
  device_name: string | null
}

/**
 * 내 OwnTracks 위치 내보내기 (다른 앱이 받아 가는 API, 조건은 query)
 * - 인증: Authorization: Bearer <내보내기 API 키> (설정 > 데이터 내보내기 API), 또는 로그인 세션
 * - 조건: from · to | days, after(이어받기), device, maxAccuracy, format(json · jsonl · geojson · csv), limit, tz
 * - 한 번에 limit 줄까지 살펴봄. hasMore 면 next 를 after 로 넘겨 이어서 받음 (응답 헤더 X-Next-Cursor · X-Has-More 도 같음)
 * - 내 기기 토큰으로 들어온 위치 + 예전 공용 토큰 위치 가운데 내 기기와 맞는 것만
 */
export default defineEventHandler(async (event) => {
  const db = await getDb()
  const userId = await resolveExportUser(event, db)
  const query = getQueryWith(event, exportLocationsQuerySchema)

  let range
  try {
    range = resolveExportRange(query)
  } catch {
    throw apiError(400, 'INVALID_INPUT', '기간이 올바르지 않습니다. from 은 to 보다 앞이어야 합니다.', { field: 'from', message: 'from < to' })
  }

  // 소유자 판단은 동기화와 같은 규칙 (모든 등록 기기와 맞춰 봄)
  const devices = await db.all<DeviceRow>(
    'SELECT id, user_id, owntracks_username, device_id, tracker_id, device_name FROM user_devices ORDER BY created_at DESC'
  )
  const wanted = (query.device || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean)
  const deviceMatches = (device: DeviceRow | null, fallbackId: string) => {
    if (!wanted.length) return true
    const names = [device?.id, device?.device_id, device?.device_name, fallbackId].filter(Boolean).map(v => String(v).toLowerCase())
    return names.some(n => wanted.includes(n))
  }

  const where = ['(user_id = ? OR user_id IS NULL)']
  const args: SqlArg[] = [userId]
  if (query.after !== undefined) {
    where.push('id > ?')
    args.push(query.after)
  }
  if (range.start) {
    where.push('timestamp >= ?')
    args.push(range.start)
  }
  if (range.end) {
    where.push('timestamp < ?')
    args.push(range.end)
  }
  if (query.maxAccuracy !== undefined) {
    where.push('(accuracy IS NULL OR accuracy <= ?)')
    args.push(query.maxAccuracy)
  }

  const rows = await db.all<RawLocationPoint>(
    `SELECT id, timestamp, lat, lng, accuracy, altitude, speed, battery, device_id, raw_json, user_id, user_device_id
     FROM owntracks_points WHERE ${where.join(' AND ')} ORDER BY id ASC LIMIT ?`,
    [...args, query.limit]
  )

  const points: ExportPoint[] = []
  for (const row of rows) {
    const identity = extractPointIdentity(row)
    const owner = resolvePointOwner(row, identity, devices)
    if (owner?.userId !== userId) continue
    const fallbackId = identity.deviceId || identity.trackerId || row.device_id || ''
    if (!deviceMatches(owner.device, fallbackId)) continue
    points.push({
      id: row.id,
      time: row.timestamp,
      lat: row.lat,
      lng: row.lng,
      accuracy: row.accuracy ?? null,
      altitude: row.altitude ?? null,
      speed: row.speed ?? null,
      battery: row.battery ?? null,
      device: owner.device?.device_name || fallbackId
    })
  }
  // 한 번에 받은 묶음 안에서는 시각 순
  points.sort((a, b) => a.time.localeCompare(b.time) || a.id - b.id)

  const hasMore = rows.length === query.limit
  const next = rows.length ? rows[rows.length - 1]!.id : (query.after ?? null)
  const { body, contentType, extension } = formatExportPoints(query.format, points, { next, hasMore, range })

  setHeader(event, 'Content-Type', contentType)
  setHeader(event, 'Content-Disposition', `inline; filename="locations_${range.label}.${extension}"`)
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(event, 'X-Has-More', hasMore ? '1' : '0')
  if (next !== null) setHeader(event, 'X-Next-Cursor', String(next))
  setHeader(event, 'X-Point-Count', String(points.length))
  return body
})

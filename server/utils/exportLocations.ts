import type { ExportPoint, ExportRange } from '#shared/utils/exportData'
import type { WaylogQueryRunner, SqlArg } from './db'
import { loadGpsDevices } from './gpsDevices'
import { toRawPoint, type GpsPointRow } from './gpsSegments'

export interface UserLocationQuery {
  range: Pick<ExportRange, 'start' | 'end'>
  /** 이 id 다음부터 (이어받기) */
  after?: number
  /** 기기 이름 · id 쉼표 목록 */
  device?: string
  maxAccuracy?: number
  limit: number
}

/**
 * 내 위치 (내보내기 API · MCP 가 같이 씀)
 * - id 순으로 limit 줄까지 살펴보고, 묶음 안에서는 시각 순
 */
export async function queryUserLocations(
  db: WaylogQueryRunner,
  userId: string,
  query: UserLocationQuery
): Promise<{ points: ExportPoint[], hasMore: boolean, next: number | null }> {
  const deviceNames = new Map((await loadGpsDevices(db, userId)).map(d => [d.id, d.name]))
  const wanted = (query.device || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean)
  const deviceMatches = (deviceId: string) => !wanted.length
    || [deviceId, deviceNames.get(deviceId) || ''].some(v => v && wanted.includes(v.toLowerCase()))

  const where = ['user_id = ?']
  const args: SqlArg[] = [userId]
  if (query.after !== undefined) {
    where.push('id > ?')
    args.push(query.after)
  }
  if (query.range.start) {
    where.push('timestamp >= ?')
    args.push(Date.parse(query.range.start))
  }
  if (query.range.end) {
    where.push('timestamp < ?')
    args.push(Date.parse(query.range.end))
  }
  if (query.maxAccuracy !== undefined) {
    where.push('(accuracy IS NULL OR accuracy <= ?)')
    args.push(query.maxAccuracy)
  }

  const rows = (await db.all<GpsPointRow>(
    `SELECT id, timestamp, lat, lng, accuracy, altitude, speed, battery, device_id, raw_json, user_id
     FROM gps_points WHERE ${where.join(' AND ')} ORDER BY id ASC LIMIT ?`,
    [...args, query.limit]
  )).map(toRawPoint)

  const points: ExportPoint[] = []
  for (const row of rows) {
    const deviceId = row.device_id || ''
    if (!deviceMatches(deviceId)) continue
    points.push({
      id: row.id,
      time: row.timestamp,
      lat: row.lat,
      lng: row.lng,
      accuracy: row.accuracy ?? null,
      altitude: row.altitude ?? null,
      speed: row.speed ?? null,
      battery: row.battery ?? null,
      device: deviceNames.get(deviceId) || deviceId
    })
  }
  points.sort((a, b) => a.time.localeCompare(b.time) || a.id - b.id)

  const hasMore = rows.length === query.limit
  const next = rows.length ? rows[rows.length - 1]!.id : (query.after ?? null)
  return { points, hasMore, next }
}

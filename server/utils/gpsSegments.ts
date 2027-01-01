/** gps_points 행과 내보내기용 좌표 */
export interface RawLocationPoint {
  id: number
  source: string
  timestamp: string
  lat: number
  lng: number
  accuracy?: number | null
  altitude?: number | null
  speed?: number | null
  battery?: number | null
  device_id?: string | null
  raw_json?: string | null
  user_id?: string | null
}

/** gps_points 행 (timestamp 는 ms 정수) */
export type GpsPointRow = Omit<RawLocationPoint, 'timestamp'> & { timestamp: number }

/** DB 의 ms 시각을 UTC ISO 문자열로 */
export const toRawPoint = (row: GpsPointRow): RawLocationPoint => ({ ...row, timestamp: new Date(row.timestamp).toISOString() })

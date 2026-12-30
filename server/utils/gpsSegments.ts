/**
 * GPS 원시 좌표 → 방문/이동 세그먼트 (순수 함수, 테스트 대상)
 * sync/relay 의 정제·클러스터링 단계를 분리한 것
 */
import { distanceMeters } from '../../shared/utils/geo.ts'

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
  /** 기기 토큰 수신 시 확정된 소유자·기기 */
  user_id?: string | null
  user_device_id?: string | null
}

/** gps_points 행 (timestamp 는 ms 정수) */
export type GpsPointRow = Omit<RawLocationPoint, 'timestamp'> & { timestamp: number }

/** DB 의 ms 시각을 중계기 좌표와 같은 UTC ISO 문자열로 */
export const toRawPoint = (row: GpsPointRow): RawLocationPoint => ({ ...row, timestamp: new Date(row.timestamp).toISOString() })

export interface GpsSegment<P extends RawLocationPoint = RawLocationPoint> {
  type: 'visit' | 'activity'
  points: P[]
}

export const MAX_GPS_ACCURACY_METERS = 200
/** 방문 판정: 첫 좌표(앵커)에서 이 거리 이내면 같은 방문 */
export const VISIT_RADIUS_METERS = 100
/** 이동 중 직전 좌표와 이 거리 이내면 정지(새 방문 시작) */
export const STOP_DISTANCE_METERS = 50

function pointAccuracy(p: RawLocationPoint): number | null {
  if (typeof p.accuracy === 'number') return p.accuracy
  if (!p.raw_json) return null
  try {
    const parsed = typeof p.raw_json === 'string' ? JSON.parse(p.raw_json) : p.raw_json
    return typeof parsed?.acc === 'number' ? parsed.acc : null
  } catch {
    return null
  }
}

/**
 * 좌표 유효성 검증, 저정확도(>200m) 제거, 시간순 정렬
 * - 정확도 좋은 점이 하나도 없으면 좌표만 유효한 점을 그대로 사용
 */
export function cleanGpsPoints<P extends RawLocationPoint>(points: P[]): P[] {
  const coordValid = points.filter(p =>
    typeof p.lat === 'number' && typeof p.lng === 'number'
    && !isNaN(p.lat) && !isNaN(p.lng) && p.lat !== 0 && p.lng !== 0
  )
  const accurate = coordValid.filter((p) => {
    const acc = pointAccuracy(p)
    return acc == null || acc <= 0 || acc <= MAX_GPS_ACCURACY_METERS
  })
  const result = accurate.length > 0 ? accurate : coordValid
  return result.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
}

/**
 * 단일 포인트 GPS 튐(A → 먼 곳 B → 다시 A) 제거
 */
export function removeGpsSpikes<P extends RawLocationPoint>(points: P[]): P[] {
  if (points.length === 0) return []
  const result: P[] = [points[0]!]
  for (let i = 1; i < points.length; i++) {
    const curr = points[i]!
    if (i < points.length - 1) {
      const prev = result[result.length - 1]!
      const next = points[i + 1]!
      const prevToNext = distanceMeters(prev.lat, prev.lng, next.lat, next.lng)
      const prevToCurr = distanceMeters(prev.lat, prev.lng, curr.lat, curr.lng)
      const currToNext = distanceMeters(curr.lat, curr.lng, next.lat, next.lng)
      if (prevToNext <= 80 && prevToCurr > 150 && currToNext > 150) continue
    }
    result.push(curr)
  }
  return result
}

/**
 * 시간순 좌표를 방문(visit) / 이동(activity) 세그먼트로 분할
 * - 방문: 앵커에서 100m 이내 유지
 * - 이동: 직전 좌표와 50m 이내로 멈추면 새 방문 시작
 */
export function clusterGpsSegments<P extends RawLocationPoint>(points: P[]): GpsSegment<P>[] {
  if (points.length === 0) return []
  const segments: GpsSegment<P>[] = []
  let current: GpsSegment<P> = { type: 'visit', points: [points[0]!] }

  for (let i = 1; i < points.length; i++) {
    const pt = points[i]!
    const prevPt = current.points[current.points.length - 1]!
    const anchorPt = current.points[0]!

    if (current.type === 'visit') {
      if (distanceMeters(anchorPt.lat, anchorPt.lng, pt.lat, pt.lng) <= VISIT_RADIUS_METERS) {
        current.points.push(pt)
      } else {
        segments.push(current)
        current = { type: 'activity', points: [prevPt, pt] }
      }
    } else if (distanceMeters(prevPt.lat, prevPt.lng, pt.lat, pt.lng) <= STOP_DISTANCE_METERS) {
      segments.push(current)
      current = { type: 'visit', points: [pt] }
    } else {
      current.points.push(pt)
    }
  }
  segments.push(current)
  return segments
}

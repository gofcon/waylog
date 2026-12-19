/**
 * 다시 계산한 GPS 세그먼트 ↔ 이미 저장된 방문/이동 기록 맞추기 (순수 함수, 테스트 대상)
 *
 * 늦게 도착한 좌표가 있으면 그 앞 방문부터 다시 계산하므로, 같은 방문·이동이 또 만들어지지 않도록
 * 저장된 기록을 찾아 시간·경로만 고치고 정말 없던 구간만 새로 만든다. 저장된 기록은 지우지 않는다.
 */
import { distanceMeters } from '../../shared/utils/geo.ts'
import { toKstTime } from '../../shared/utils/date.ts'
import type { GpsSegment, RawLocationPoint } from './gpsSegments.ts'

/** 다시 계산한 방문의 중심이 저장된 방문과 이 거리 이내면 같은 방문 */
export const SAME_VISIT_METERS = 150

export interface StoredGpsEventRow {
  id: string
  timestamp: string
  lat?: number | null
  lng?: number | null
  metadata_json?: string | null
}

export interface StoredGpsEvent {
  id: string
  type: 'visit' | 'activity'
  startMs: number
  endMs: number
  lat: number
  lng: number
  pointCount: number
  /** 사용자가 시각을 직접 고친 기록: 시작 시각을 바꾸지 않는다 */
  timeEdited: boolean
}

export type GpsEventChange<P extends RawLocationPoint = RawLocationPoint>
  = | { kind: 'insert', segment: GpsSegment<P> }
    | { kind: 'visit-time', id: string, startMs: number, endMs: number, pointCount: number }
    | { kind: 'activity-path', id: string, points: P[] }

/** 저장된 기록의 시각은 초 단위라 좌표 시각도 초 단위로 맞춰 비교 */
export function pointMs(p: Pick<RawLocationPoint, 'timestamp'>): number {
  return Math.floor(new Date(p.timestamp).getTime() / 1000) * 1000
}

/** 시간대 표시가 없는 KST 로컬 시각 → ms */
export function kstLocalToMs(value: string): number {
  return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}+09:00`)
}

export function parseStoredGpsEvent(row: StoredGpsEventRow): StoredGpsEvent | null {
  try {
    const meta = JSON.parse(row.metadata_json || '{}')
    const type = meta.activityType ? 'activity' : 'visit'
    const startMs = kstLocalToMs(String(meta.startTime || row.timestamp))
    const endMs = meta.endTime ? kstLocalToMs(String(meta.endTime)) : startMs
    const lat = Number(meta.rawLocation?.lat ?? row.lat)
    const lng = Number(meta.rawLocation?.lng ?? row.lng)
    if (![startMs, endMs, lat, lng].every(Number.isFinite)) return null
    const pathLength = Array.isArray(meta.simplifiedRawPath) ? meta.simplifiedRawPath.length : 0
    return {
      id: row.id,
      type,
      startMs,
      endMs,
      lat,
      lng,
      pointCount: type === 'activity' ? pathLength : Number(meta.pointCount) || 0,
      timeEdited: Boolean(meta.startTime) && kstLocalToMs(row.timestamp) !== startMs
    }
  } catch {
    return null
  }
}

export function segmentCenter(points: Pick<RawLocationPoint, 'lat' | 'lng'>[]): { lat: number, lng: number } {
  return {
    lat: points.reduce((sum, p) => sum + p.lat, 0) / points.length,
    lng: points.reduce((sum, p) => sum + p.lng, 0) / points.length
  }
}

/**
 * @param segments 문맥 좌표(앞 방문부터)와 새 좌표를 합쳐 다시 계산한 세그먼트 (시간순)
 * @param stored 같은 기기의 저장된 기록
 * @param points 다시 계산에 쓴 좌표 전체
 * @param isNew 이번에 새로 처리하는 좌표인지 — 새 좌표가 없는 구간은 만들지 않는다 (사용자가 지운 기록 되살림 방지)
 */
export function planGpsEventChanges<P extends RawLocationPoint>(
  segments: GpsSegment<P>[],
  stored: StoredGpsEvent[],
  points: P[],
  isNew: (p: P) => boolean
): GpsEventChange<P>[] {
  const changes: GpsEventChange<P>[] = []
  const events = [...stored].sort((a, b) => a.startMs - b.startMs)
  const claimed = new Set<string>()
  const times = points.map(pointMs)
  const countBetween = (from: number, to: number) => times.filter(ms => ms >= from && ms <= to).length
  const dateOf = (ms: number) => toKstTime(new Date(ms).toISOString()).dateStr
  // 기록을 만들 때 쓴 좌표가 모두 있어야 다시 계산한 결과로 바꿀 수 있다 (중계기 좌표는 DB 에 없음)
  const rebuildable = new Set(
    events.filter(e => !e.timeEdited && e.pointCount > 0 && countBetween(e.startMs, e.endMs) >= e.pointCount).map(e => e.id)
  )

  for (const segment of segments) {
    if (segment.points.length === 0) continue
    const startMs = pointMs(segment.points[0]!)
    const endMs = pointMs(segment.points[segment.points.length - 1]!)
    const hasNew = segment.points.some(isNew)
    const center = segmentCenter(segment.points)

    const matches = events.filter(e =>
      e.type === segment.type && e.startMs <= endMs && e.endMs >= startMs
      && (e.type === 'activity' || distanceMeters(e.lat, e.lng, center.lat, center.lng) <= SAME_VISIT_METERS)
    )
    const free = matches.filter(e => !claimed.has(e.id))

    if (free.length === 0) {
      // 하나였던 기록이 새 좌표로 나뉜 경우(앞부분은 이미 맞춰짐)도 새 기록으로 만든다
      if (matches.length === 0 ? hasNew : matches.every(e => rebuildable.has(e.id))) {
        changes.push({ kind: 'insert', segment })
      }
      continue
    }
    for (const e of free) claimed.add(e.id)

    if (segment.type === 'visit') {
      const first = free[0]!
      const last = free.reduce((a, b) => (b.endMs > a.endMs ? b : a))
      const exact = free.length === 1 && rebuildable.has(first.id)
      for (const e of new Set([first, last])) {
        let nextStart = e.startMs
        let nextEnd = e.endMs
        if (e === first && !e.timeEdited && (exact || startMs < e.startMs) && dateOf(startMs) === dateOf(e.startMs)) nextStart = startMs
        if (e === last && (exact || endMs > e.endMs)) nextEnd = endMs
        if (nextStart === e.startMs && nextEnd === e.endMs) continue
        const count = countBetween(nextStart, nextEnd)
        changes.push({
          kind: 'visit-time',
          id: e.id,
          startMs: nextStart,
          endMs: nextEnd,
          pointCount: exact ? count : Math.max(count, e.pointCount)
        })
      }
      continue
    }

    if (free.every(e => rebuildable.has(e.id))) {
      // 여러 번의 동기화로 나뉜 이동은 나뉜 그대로 두고 각자의 경로만 채운다
      free.forEach((e, i) => {
        const from = i === 0 ? startMs : e.startMs
        const to = i === free.length - 1 ? endMs : free[i + 1]!.startMs
        const path = segment.points.filter(p => pointMs(p) >= from && pointMs(p) <= to)
        const changed = path.length !== e.pointCount || from !== e.startMs || pointMs(path[path.length - 1] || segment.points[0]!) !== e.endMs
        if (path.length >= 2 && changed && dateOf(from) === dateOf(e.startMs)) {
          changes.push({ kind: 'activity-path', id: e.id, points: path })
        }
      })
    } else {
      // 원래 좌표가 다 없으면 저장된 이동은 그대로 두고 그 뒤로 이어진 부분만 추가
      const coveredUntil = Math.max(...free.map(e => e.endMs))
      const tail = segment.points.filter(p => pointMs(p) >= coveredUntil)
      if (tail.length >= 2 && tail.some(isNew)) {
        changes.push({ kind: 'insert', segment: { type: 'activity', points: tail } })
      }
    }
  }

  return changes
}

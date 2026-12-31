import type { ExportPoint } from './exportData.ts'
import { distanceMeters } from './geo.ts'

/** GPS 원본 → 경로 · 속도 · 이동 요약 (활동 > GPS, 순수 함수) */

export interface TrackPoint extends ExportPoint {
  ms: number
  /** 이 점까지 움직인 구간의 출발점. 제자리이거나 첫 점이면 null */
  from: { lat: number, lng: number } | null
  /** 움직인 거리 (제자리 흔들림은 0) */
  hopMeters: number
  /** 움직이는 데 걸린 시간 */
  hopMs: number
  /** 구간의 평균 속도. 기록이 끊긴 구간은 null */
  hopKmh: number | null
  /** 기기가 잰 속도, 없으면 구간 평균 속도 */
  speedKmh: number | null
  speedEstimated: boolean
  /** 오래 기록이 없다가 다른 곳에서 이어진 구간 */
  isGap: boolean
}

/** 이보다 가까운 움직임은 제자리 흔들림. 오차가 더 크면 오차까지 (최대 MAX_NOISE_METERS) */
const MIN_HOP_METERS = 30
const MAX_NOISE_METERS = 100
/** 이보다 오차가 큰 점은 쓰지 않음 (동기화의 정제 기준과 같음) */
const MAX_ACCURACY_METERS = 200
/** 이보다 오래 기록이 없으면 경로와 속도를 알 수 없는 구간 */
const GAP_MS = 20 * 60_000
/** 잠깐 먼 곳에 찍혔다가 돌아온 점들 */
const SPIKE_MAX_POINTS = 4
const SPIKE_WINDOW_MS = 6 * 60_000
const SPIKE_KMH = 130

const between = (a: ExportPoint, b: ExportPoint) => distanceMeters(a.lat, a.lng, b.lat, b.lng)
const toKmh = (meters: number, ms: number) => ms > 0 ? meters / (ms / 1000) * 3.6 : 0

type TimedPoint = ExportPoint & { ms: number }

/** a 다음부터 튄 점의 수. 없으면 0 */
function spikeLength(points: TimedPoint[], prev: TimedPoint, start: number): number {
  // 한 점만 먼 곳에 찍히고 제자리로 돌아옴 (시간과 관계없이)
  const curr = points[start]!
  const next = points[start + 1]
  if (next && between(prev, next) <= 80 && between(prev, curr) > 150 && between(curr, next) > 150) return 1

  // 여러 점이 튐: 갑자기 먼 곳으로 갔다가 원래 있던 곳 근처로 돌아옴
  let path = between(prev, curr)
  if (toKmh(path, curr.ms - prev.ms) <= SPIKE_KMH) return 0
  for (let count = 1; count <= SPIKE_MAX_POINTS; count++) {
    const from = points[start + count - 1]!
    const back = points[start + count]
    if (!back || back.ms - prev.ms > SPIKE_WINDOW_MS) return 0
    path += between(from, back)
    const direct = between(prev, back)
    if (path - direct > 1000 && direct < path * 0.3) return count
  }
  return 0
}

function cleanPoints(points: ExportPoint[]): TimedPoint[] {
  const sorted = points
    .map(p => ({ ...p, ms: Date.parse(p.time) }))
    .filter(p => Number.isFinite(p.ms) && Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0)
      && (p.accuracy === null || p.accuracy <= MAX_ACCURACY_METERS))
    .sort((a, b) => a.ms - b.ms || a.id - b.id)
  const result: TimedPoint[] = []
  for (let i = 0; i < sorted.length; i++) {
    const prev = result[result.length - 1]
    if (prev) i += spikeLength(sorted, prev, i)
    result.push(sorted[i]!)
  }
  return result
}

function buildDeviceTrack(points: ExportPoint[]): TrackPoint[] {
  /** 마지막으로 움직여 도착한 곳. ms 는 그곳에 있던 마지막 시각 */
  let anchor: TimedPoint | null = null
  return cleanPoints(points).map((point) => {
    const measured = point.speed !== null && point.speed >= 0 ? point.speed : null
    const base = { ...point, from: null, hopMeters: 0, hopMs: 0, hopKmh: null, speedKmh: measured, speedEstimated: false, isGap: false }
    if (!anchor) {
      anchor = point
      return base
    }
    const start: TimedPoint = anchor
    const hopMeters = between(start, point)
    const noise = Math.min(MAX_NOISE_METERS, Math.max(MIN_HOP_METERS, point.accuracy ?? 0, start.accuracy ?? 0))
    if (hopMeters <= noise) {
      anchor = { ...start, ms: point.ms, accuracy: Math.min(start.accuracy ?? noise, point.accuracy ?? noise) }
      return { ...base, hopKmh: 0, speedKmh: measured ?? 0, speedEstimated: measured === null }
    }
    anchor = point
    const hopMs = point.ms - start.ms
    const isGap = hopMs > GAP_MS
    const hopKmh = isGap || hopMs <= 0 ? null : toKmh(hopMeters, hopMs)
    return {
      ...base,
      from: { lat: start.lat, lng: start.lng },
      hopMeters,
      hopMs,
      hopKmh,
      speedKmh: measured ?? hopKmh,
      speedEstimated: measured === null && hopKmh !== null,
      isGap
    }
  })
}

/** 튄 점을 빼고 기기별로 이은 경로 (시각 순) */
export function buildGpsTrack(points: ExportPoint[]): TrackPoint[] {
  const byDevice = new Map<string, ExportPoint[]>()
  for (const point of points) byDevice.set(point.device, [...(byDevice.get(point.device) || []), point])
  return [...byDevice.values()].flatMap(buildDeviceTrack).sort((a, b) => a.ms - b.ms || a.id - b.id)
}

export type SpeedBand = 'walk' | 'slow' | 'city' | 'fast'
export const SPEED_BANDS: { id: SpeedBand, maxKmh: number }[] = [
  { id: 'walk', maxKmh: 7 },
  { id: 'slow', maxKmh: 25 },
  { id: 'city', maxKmh: 60 },
  { id: 'fast', maxKmh: Infinity }
]
export const speedBandOf = (kmh: number): SpeedBand => SPEED_BANDS.find(band => kmh < band.maxKmh)?.id ?? 'fast'

/** 가장 빠른 점. 기기가 잰 속도가 있으면 그중에서, 없으면 추정값에서 */
export function fastestPoint(track: TrackPoint[]): TrackPoint | null {
  const moving = track.filter(p => (p.speedKmh ?? 0) > 0)
  const measured = moving.filter(p => !p.speedEstimated)
  return (measured.length ? measured : moving).reduce<TrackPoint | null>((best, p) => !best || p.speedKmh! > best.speedKmh! ? p : best, null)
}

export interface MoveItem {
  is_activity: boolean
  activity_type: string | null
  distance_meters: number | null
  duration_minutes: number | null
}

export interface ModeSummary {
  type: string | null
  meters: number
  minutes: number
}

export interface MoveSummary {
  meters: number
  minutes: number
  stayMinutes: number
  modes: ModeSummary[]
}

/**
 * 이동 · 체류 요약
 * - 앱이 나눈 이동이 있으면 그 거리와 시간을 씀 (발자취와 같은 숫자)
 * - 없으면 GPS 경로로 계산. 이동 수단과 체류 시간은 알 수 없음
 */
export function summarizeMoves(items: MoveItem[], track: TrackPoint[]): MoveSummary {
  const modes = new Map<string | null, ModeSummary>()
  let stayMinutes = 0
  for (const item of items) {
    const minutes = item.duration_minutes || 0
    if (!item.is_activity) {
      stayMinutes += minutes
      continue
    }
    // 버스와 승용차는 화면에서 모두 '차량'
    const type = item.activity_type === 'IN_PASSENGER_VEHICLE' ? 'IN_BUS' : item.activity_type
    const mode = modes.get(type) || { type, meters: 0, minutes: 0 }
    mode.meters += item.distance_meters || 0
    mode.minutes += minutes
    modes.set(type, mode)
  }
  const list = [...modes.values()].sort((a, b) => b.meters - a.meters)
  if (list.length) {
    return {
      meters: list.reduce((sum, m) => sum + m.meters, 0),
      minutes: list.reduce((sum, m) => sum + m.minutes, 0),
      stayMinutes,
      modes: list
    }
  }
  const moving = track.filter(p => p.from && !p.isGap)
  return {
    meters: track.reduce((sum, p) => sum + p.hopMeters, 0),
    minutes: Math.round(moving.reduce((sum, p) => sum + p.hopMs, 0) / 60_000),
    stayMinutes,
    modes: []
  }
}

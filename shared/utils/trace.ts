import { kstToMs } from './date.ts'

/**
 * GTrace 앱이 정리한 하루 동선 파일 (저장소 trace/YYYY/MM/YYYY-MM-DD-<기기>.jsonl)
 * - 한 줄에 방문 또는 이동 하나. 파일은 그날의 최종 상태이고, 빈 파일은 모두 지운 날
 * - 메시지 · 사진이 어느 장소의 것인지는 앱이 정한 이 파일만 따름 (웹은 추측하지 않음)
 */
export const TRACE_FOLDER = 'trace/'

const TRACE_VERSION = 1
const TRACE_FILE_RE = /\/(\d{4}-\d{2}-\d{2})-([\w-]+)\.jsonl$/

export interface TracePhoto {
  key: string
  name: string
  takenAt: string | null
}

export interface TraceEntry {
  id: string
  type: 'visit' | 'move'
  start: string
  end: string | null
  minutes: number | null
  name: string
  placeUid: string | null
  address: string
  lat: number | null
  lng: number | null
  source: string
  distance: number | null
  activity: string | null
  endLat: number | null
  endLng: number | null
  messages: string[]
  photos: TracePhoto[]
}

/** 동선 파일의 날짜 · 기기. 다른 파일이면 null */
export function parseTraceKey(key: string): { date: string, device: string } | null {
  const m = key.match(TRACE_FILE_RE)
  return m ? { date: m[1]!, device: m[2]! } : null
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function toEntry(raw: unknown): TraceEntry {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (o.v !== TRACE_VERSION) throw new Error(`모르는 동선 형식입니다 (v=${String(o.v)})`)
  const id = text(o.id)
  const start = text(o.start)
  if (!id || !Number.isFinite(kstToMs(start)) || (o.type !== 'visit' && o.type !== 'move')) {
    throw new Error('동선 줄에 id · 시각 · 종류가 없습니다')
  }
  return {
    id,
    type: o.type,
    start,
    end: Number.isFinite(kstToMs(text(o.end))) ? text(o.end) : null,
    minutes: number(o.minutes),
    name: text(o.name),
    placeUid: text(o.placeUid) || null,
    address: text(o.address),
    lat: number(o.lat),
    lng: number(o.lng),
    source: text(o.source),
    distance: number(o.distance),
    activity: text(o.activity) || null,
    endLat: number(o.endLat),
    endLng: number(o.endLng),
    messages: Array.isArray(o.messages) ? o.messages.map(text).filter(Boolean) : [],
    photos: Array.isArray(o.photos)
      ? o.photos.flatMap((p: Record<string, unknown> | null) => {
          const key = text(p?.key)
          return key && !key.split('/').includes('..') ? [{ key, name: text(p?.name), takenAt: text(p?.takenAt) || null }] : []
        })
      : []
  }
}

/** 한 줄이라도 못 읽으면 예외: 일부만 반영하면 나머지 방문이 지워진 것으로 보이기 때문 */
export function parseTraceJsonl(content: string): TraceEntry[] {
  return content.split(/\r?\n/).filter(line => line.trim()).map(line => toEntry(JSON.parse(line)))
}

const ACTIVITY_TYPES: Record<string, string> = { driving: 'IN_PASSENGER_VEHICLE' }

/** 앱의 이동 수단 이름 → 화면이 쓰는 이름 (구글 타임라인과 같음) */
export const traceActivityType = (activity: string | null) =>
  activity ? ACTIVITY_TYPES[activity.toLowerCase()] || activity.toUpperCase() : 'UNKNOWN'

export interface TimeSpan {
  id: string
  startMs: number
  endMs: number
}

/** 웹이 만들었던 방문이나 앱이 id 를 바꾼 방문 → 같은 방문. 짧은 쪽의 절반 이상 겹친 것 중 가장 많이 겹친 것 */
export function findSameVisit(old: TimeSpan, visits: TimeSpan[]): string | null {
  let best: { id: string, overlap: number } | null = null
  for (const visit of visits) {
    const overlap = Math.min(old.endMs, visit.endMs) - Math.max(old.startMs, visit.startMs)
    const shorter = Math.min(old.endMs - old.startMs, visit.endMs - visit.startMs)
    if (overlap < 0 || overlap * 2 < shorter) continue
    if (!best || overlap > best.overlap) best = { id: visit.id, overlap }
  }
  return best?.id ?? null
}

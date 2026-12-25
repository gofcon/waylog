/**
 * 데이터 내보내기 API 공용 계산 (서버 · 화면 · 테스트가 같이 씀)
 * - 기간 조건을 UTC 범위로, 위치 목록을 형식별 본문으로 바꿈
 */

export interface ExportRangeInput {
  from?: string
  to?: string
  days?: number
  after?: number
  tz: string
}

export interface ExportRange {
  /** 포함 (ISO, UTC) */
  start: string | null
  /** 미포함 (ISO, UTC) */
  end: string | null
  /** 파일 이름에 쓰는 기간 표시 */
  label: string
}

export interface ExportPoint {
  id: number
  time: string
  lat: number
  lng: number
  accuracy: number | null
  altitude: number | null
  speed: number | null
  battery: number | null
  device: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 24 * 60 * 60 * 1000

/** utcMs 시각에 tz 가 UTC 보다 얼마나 앞서는지 (ms) */
function zoneOffsetMs(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).formatToParts(new Date(utcMs))
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value || 0)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return asUtc - Math.floor(utcMs / 1000) * 1000
}

/** tz 의 그날 0시 (UTC ms) */
export function zonedStartOfDay(date: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const guess = Date.UTC(y, m - 1, d)
  const first = guess - zoneOffsetMs(guess, tz)
  return guess - zoneOffsetMs(first, tz)
}

/** utcMs 가 tz 에서 며칠인지 (YYYY-MM-DD) */
export function zonedDate(utcMs: number, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(utcMs))
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/**
 * 조건 → UTC 범위
 * - from · to: 날짜면 tz 기준 from 0시 ~ to 다음 날 0시, 시각이면 그대로 (to 미포함)
 * - days: 오늘 포함 최근 N일
 * - 기간 조건이 없고 after 도 없으면 오늘 하루
 */
export function resolveExportRange(input: ExportRangeInput, nowMs = Date.now()): ExportRange {
  const today = zonedDate(nowMs, input.tz)
  if (input.from || input.to) {
    const start = input.from
      ? (DATE_RE.test(input.from) ? zonedStartOfDay(input.from, input.tz) : Date.parse(input.from))
      : null
    const end = input.to
      ? (DATE_RE.test(input.to) ? zonedStartOfDay(addDays(input.to, 1), input.tz) : Date.parse(input.to))
      : null
    if (start !== null && end !== null && start >= end) throw new Error('RANGE_INVALID')
    const fromLabel = input.from ? (DATE_RE.test(input.from) ? input.from : zonedDate(start!, input.tz)) : 'start'
    const toLabel = input.to ? (DATE_RE.test(input.to) ? input.to : zonedDate(end! - 1, input.tz)) : today
    return {
      start: start === null ? null : new Date(start).toISOString(),
      end: end === null ? null : new Date(end).toISOString(),
      label: fromLabel === toLabel ? fromLabel : `${fromLabel}_${toLabel}`
    }
  }
  if (input.days || input.after === undefined) {
    const days = input.days || 1
    const first = addDays(today, -(days - 1))
    return {
      start: new Date(zonedStartOfDay(first, input.tz)).toISOString(),
      end: null,
      label: days === 1 ? today : `${first}_${today}`
    }
  }
  return { start: null, end: null, label: `after-${input.after}` }
}

const CSV_COLUMNS: (keyof ExportPoint)[] = ['id', 'time', 'lat', 'lng', 'accuracy', 'altitude', 'speed', 'battery', 'device']

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  const text = String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** 형식별 본문과 Content-Type */
export function formatExportPoints(
  format: 'json' | 'jsonl' | 'geojson' | 'csv',
  points: ExportPoint[],
  meta: { next: number | null, hasMore: boolean, range: ExportRange }
): { body: string, contentType: string, extension: string } {
  switch (format) {
    case 'jsonl':
      return {
        body: points.map(p => JSON.stringify(p)).join('\n') + (points.length ? '\n' : ''),
        contentType: 'application/x-ndjson; charset=utf-8',
        extension: 'jsonl'
      }
    case 'csv':
      return {
        body: [CSV_COLUMNS.join(','), ...points.map(p => CSV_COLUMNS.map(c => csvCell(p[c])).join(','))].join('\n') + '\n',
        contentType: 'text/csv; charset=utf-8',
        extension: 'csv'
      }
    case 'geojson':
      return {
        body: JSON.stringify({
          type: 'FeatureCollection',
          features: points.map(({ lat, lng, altitude, ...props }) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: altitude === null ? [lng, lat] : [lng, lat, altitude] },
            properties: { ...props, altitude }
          }))
        }),
        contentType: 'application/geo+json; charset=utf-8',
        extension: 'geojson'
      }
    default:
      return {
        body: JSON.stringify({
          dataset: 'locations',
          range: { start: meta.range.start, end: meta.range.end },
          count: points.length,
          next: meta.next,
          hasMore: meta.hasMore,
          points
        }),
        contentType: 'application/json; charset=utf-8',
        extension: 'json'
      }
  }
}

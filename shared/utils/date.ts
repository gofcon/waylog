export const KST_OFFSET_MS = 9 * 60 * 60 * 1000

const DATE_STR_RE = /^\d{4}-\d{2}-\d{2}$/

export function isValidDateStr(value: string): boolean {
  return DATE_STR_RE.test(value)
}

/** 현재 시각 기준 한국 표준시(KST, UTC+9) 날짜 (YYYY-MM-DD) */
/** 'YYYY-MM-DD' 에서 며칠 뒤(앞) */
export function addDaysStr(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}

export function getTodayKst(): string {
  return new Date(Date.now() + KST_OFFSET_MS).toISOString().split('T')[0]
}

/** Unix timestamp(ms)를 KST 로컬 ISO 문자열(YYYY-MM-DDTHH:mm:ss)로 변환 */
export function toKstLocalIso(unixMs: number): string {
  const kstDate = new Date(unixMs + KST_OFFSET_MS)
  const yyyy = kstDate.getUTCFullYear()
  const mm = String(kstDate.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(kstDate.getUTCDate()).padStart(2, '0')
  const hh = String(kstDate.getUTCHours()).padStart(2, '0')
  const min = String(kstDate.getUTCMinutes()).padStart(2, '0')
  const ss = String(kstDate.getUTCSeconds()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}`
}

/** 기록의 시각 형식: 한국 시각 + 시간대 (YYYY-MM-DDTHH:mm:ss+09:00) */
export function toKstIso(unixMs: number): string {
  return `${toKstLocalIso(unixMs)}+09:00`
}

/** 시각 문자열 → ms. 시간대 표시가 없으면 한국 시각으로 읽음 (서버와 브라우저의 시간대와 무관) */
export function kstToMs(value?: string | null): number {
  if (!value) return NaN
  const iso = value.trim().replace(' ', 'T')
  return Date.parse(/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) || !iso.includes('T') ? iso : `${iso}+09:00`)
}

/** 시각 문자열을 기록의 시각 형식으로. 읽을 수 없으면 null */
export function normalizeKstTimestamp(value?: string | null): string | null {
  const ms = kstToMs(value)
  return Number.isFinite(ms) ? toKstIso(ms) : null
}

/** ISO 문자열을 KST 로컬 ISO / 날짜 / 표시 문자열로 변환 */
export function toKstTime(isoStr: string): { localIso: string, dateStr: string, displayStr: string } {
  const d = new Date(isoStr)
  if (isNaN(d.getTime())) {
    const raw = isoStr.replace('Z', '').split('.')[0]
    return { localIso: raw, dateStr: raw.split('T')[0], displayStr: raw.replace('T', ' ') }
  }
  const localIso = toKstLocalIso(d.getTime())
  const dateStr = localIso.split('T')[0]
  const displayStr = localIso.replace('T', ' ')
  return { localIso, dateStr, displayStr }
}

/** 한국어 로케일 KST 시각 문자열 (예: 2026. 12. 07. 00:30:00) */
export function formatKstKorean(isoStr?: string | null, fallback = ''): string {
  if (!isoStr) return fallback
  const d = new Date(isoStr)
  if (isNaN(d.getTime())) return isoStr
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(d)
}

/** 상대 시각 표시 (예: '방금 전', '5분 전', '3시간 전') */
export function formatTimeAgo(isoStr: string): string {
  const d = new Date(isoStr)
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000)
  if (isNaN(diffSec) || diffSec < 0) return '방금 전'
  if (diffSec < 60) return `${diffSec}초 전`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}분 전`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}시간 전`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays}일 전`
}

/** ISO 또는 로컬 타임스탬프에서 HH:mm 추출 */
export function extractTimeHHmm(ts?: string | null): string {
  if (!ts) return ''
  if (ts.includes('T')) {
    return ts.split('T')[1].substring(0, 5)
  }
  return ts.substring(0, 5)
}

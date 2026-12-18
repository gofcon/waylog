// 개인 색 (사용자마다 하나): 지도 노드 · 경로 · 사용자 배지에 쓰는 HEX
// - 저장: user.color (없으면 예전 기기 색 user_devices.color, 그것도 없으면 기본 색)
// - 화면은 서버가 기록마다 붙여 보내는 device_color(= 주인의 개인 색)를 그대로 씀

export const DEFAULT_PERSONAL_COLOR = '#4f46e5'

const HEX_RE = /^#[0-9a-f]{6}$/i

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_RE.test(value.trim())
}

/** 개인 색 결정: 사용자 색 → 기기 색 → 기본 색 */
export function resolvePersonalColor(userColor?: string | null, deviceColor?: string | null): string {
  if (isHexColor(userColor)) return userColor.trim().toLowerCase()
  if (isHexColor(deviceColor)) return deviceColor.trim().toLowerCase()
  return DEFAULT_PERSONAL_COLOR
}

/** SQL 조회용: 사용자 색 → 기기 색 (u = user, d = user_devices 별칭) */
export const PERSONAL_COLOR_SQL = `COALESCE(NULLIF(TRIM(u.color), ''), d.color)`

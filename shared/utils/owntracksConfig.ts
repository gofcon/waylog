export interface AutoDeviceSeedUser {
  id?: string | null
  name?: string | null
  email?: string | null
}

export interface ExistingDeviceIdentity {
  owntracks_username?: string | null
  device_id?: string | null
  tracker_id?: string | null
}

export interface GeneratedDeviceCredentials {
  owntracks_username: string
  device_id: string
  tracker_id: string
}

export interface OwnTracksWaypoint {
  _type: 'waypoint'
  desc: string
  lat: number
  lon: number
  rad: number
  tst: number
}

export interface OwnTracksConfigInput {
  url: string
  username: string
  deviceId: string
  trackerId: string
  waypoints?: OwnTracksWaypoint[]
}

export interface OwnTracksConfigPayload {
  _type: 'configuration'
  mode: 3
  url: string
  username: string
  deviceId: string
  tid: string
  monitoring: 1
  locatorDisplacement: number
  locatorInterval: number
  moveModeLocatorInterval: number
  ignoreInaccurateLocations: number
  ignoreStaleLocations: number
  pubExtendedData: true
  waypoints?: OwnTracksWaypoint[]
}

export const MAX_OWNTRACKS_WAYPOINTS = 10
export const MAX_QR_WAYPOINTS = MAX_OWNTRACKS_WAYPOINTS

const ALPHANUM_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

function sanitizeIdentifier(raw: string, fallback: string, maxLength = 16): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, maxLength)
  return cleaned || fallback
}

/**
 * 로그인 사용자 정보와 기존 등록 기기 목록을 바탕으로
 * 중복되지 않는 OwnTracks 식별자(username, device_id, 2글자 TID)를 자동 생성
 */
export function generateAutoDeviceCredentials(
  user: AutoDeviceSeedUser | null | undefined,
  existingDevices: ExistingDeviceIdentity[]
): GeneratedDeviceCredentials {
  const emailLocal = (user?.email || '').split('@')[0] || ''
  const username = sanitizeIdentifier(emailLocal || user?.name || user?.id || '', 'user', 16)

  const usedDevicePairs = new Set(
    existingDevices.map(d => `${(d.owntracks_username || '').toLowerCase()}:${(d.device_id || '').toLowerCase()}`)
  )

  let deviceId = 'phone'
  let suffix = 2
  while (usedDevicePairs.has(`${username}:${deviceId}`)) {
    deviceId = `phone${suffix}`
    suffix++
  }

  const usedTids = new Set(
    existingDevices
      .map(d => (d.tracker_id || '').trim().toUpperCase())
      .filter(Boolean)
  )

  const upperLetters = username.replace(/[^a-z0-9]/g, '').toUpperCase()
  const firstChar = upperLetters[0] || 'G'
  const secondChar = upperLetters[1] || '1'

  const candidates: string[] = [
    `${firstChar}${secondChar}`
  ]
  for (let i = 2; i < upperLetters.length; i++) {
    candidates.push(`${firstChar}${upperLetters[i]}`)
  }
  for (const ch of ALPHANUM_CHARS) {
    candidates.push(`${firstChar}${ch}`)
  }

  let trackerId = ''
  for (const cand of candidates) {
    if (cand.length === 2 && !usedTids.has(cand)) {
      trackerId = cand
      break
    }
  }

  if (!trackerId) {
    outer: for (const a of ALPHANUM_CHARS) {
      for (const b of ALPHANUM_CHARS) {
        const cand = `${a}${b}`
        if (!usedTids.has(cand)) {
          trackerId = cand
          break outer
        }
      }
    }
  }

  return {
    owntracks_username: username,
    device_id: deviceId,
    tracker_id: trackerId || 'GL'
  }
}

/**
 * 저장된 주요 장소 목록을 OwnTracks 공식 waypoint 배열로 변환 (iOS 20개 제한 대응)
 */
export function buildOwnTracksWaypoints(
  places: Array<{ title: string, lat: number, lng: number, radius?: number | null }>,
  baseTimestampSec = Math.floor(Date.now() / 1000)
): OwnTracksWaypoint[] {
  return places
    .filter(p => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)) && String(p.title || '').trim().length > 0)
    .slice(0, MAX_OWNTRACKS_WAYPOINTS)
    .map((p, idx) => ({
      _type: 'waypoint',
      desc: String(p.title).trim(),
      lat: Number(p.lat),
      lon: Number(p.lng),
      rad: Math.max(10, Math.min(1000, Math.round(Number(p.radius) || 30))),
      tst: baseTimestampSec + idx
    }))
}

/**
 * OwnTracks Android / iOS 공용 .otrc 설정 JSON 생성
 * - mode: 3 (HTTP)
 * - monitoring: 1 (Significant Changes — 배터리 절약 + 이동 감지)
 */
export function buildOwnTracksConfigPayload(input: OwnTracksConfigInput): OwnTracksConfigPayload {
  const payload: OwnTracksConfigPayload = {
    _type: 'configuration',
    mode: 3,
    url: input.url.trim(),
    username: input.username.trim() || 'user',
    deviceId: input.deviceId.trim() || 'phone',
    tid: input.trackerId.trim().toUpperCase().slice(0, 2) || 'GL',
    monitoring: 1,
    locatorDisplacement: 100,
    locatorInterval: 180,
    moveModeLocatorInterval: 30,
    ignoreInaccurateLocations: 100,
    ignoreStaleLocations: 0,
    pubExtendedData: true
  }

  if (input.waypoints && input.waypoints.length > 0) {
    payload.waypoints = input.waypoints.slice(0, MAX_OWNTRACKS_WAYPOINTS)
  }

  return payload
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const b of bytes) {
    binary += String.fromCharCode(b)
  }
  if (typeof btoa === 'function') {
    return btoa(binary)
  }
  return Buffer.from(bytes).toString('base64')
}

/**
 * OwnTracks 앱에서 QR 스캔 또는 모바일 탭으로 바로 설정을 불러오는 공식 딥링크 생성
 */
export function buildOwnTracksDeepLink(payload: OwnTracksConfigPayload): string {
  const json = JSON.stringify(payload)
  const base64 = encodeUtf8Base64(json)
  return `owntracks:///config?inline=${encodeURIComponent(base64)}`
}

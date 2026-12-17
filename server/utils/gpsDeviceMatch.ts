/**
 * GPS 좌표 → 등록 기기 매칭 (순수 함수, 테스트 대상)
 * 우선순위: Username+Device ID → Username → Device ID → Tracker ID
 * - 호출하는 쪽에서 devices 를 활성 조직 기기 우선으로 정렬해서 넘긴다 (TID 는 조직 안에서만 유일)
 */
import type { RawLocationPoint } from './gpsSegments.ts'

export interface PointIdentity {
  username: string
  deviceId: string
  trackerId: string
}

export interface MatchableDevice {
  owntracks_username?: string | null
  device_id?: string | null
  tracker_id?: string | null
}

export function extractPointIdentity(pt: Pick<RawLocationPoint, 'device_id' | 'raw_json'>): PointIdentity {
  let username = ''
  let deviceId = pt.device_id || ''
  let trackerId = ''

  if (pt.raw_json) {
    try {
      const parsed = typeof pt.raw_json === 'string' ? JSON.parse(pt.raw_json) : pt.raw_json
      if (parsed.tid) trackerId = String(parsed.tid).trim()
      if (parsed.topic) {
        const parts = String(parsed.topic).split('/')
        if (parts.length >= 2) username = parts[1]!
        if (parts.length >= 3) deviceId = parts[2]!
      }
      if (parsed.username && !username) username = String(parsed.username)
      if (parsed.device && !deviceId) deviceId = String(parsed.device)
    } catch {
      // ignore
    }
  }

  return { username, deviceId, trackerId }
}

export function findMatchingDevice<D extends MatchableDevice>(identity: PointIdentity, devices: D[]): D | null {
  const uName = identity.username.toLowerCase()
  const dId = identity.deviceId.toLowerCase()
  const tid = identity.trackerId.toLowerCase()

  // 1. Username + Device ID 일치 (최우선)
  if (uName && dId) {
    const match = devices.find(d =>
      (d.owntracks_username && d.owntracks_username.toLowerCase() === uName)
      && (d.device_id && d.device_id.toLowerCase() === dId)
    )
    if (match) return match
  }

  // 2. Username 단독 일치
  if (uName) {
    const match = devices.find(d => d.owntracks_username && d.owntracks_username.toLowerCase() === uName)
    if (match) return match
  }

  // 3. Device ID 단독 일치
  if (dId) {
    const match = devices.find(d => d.device_id && d.device_id.toLowerCase() === dId)
    if (match) return match
  }

  // 4. Tracker ID (TID) 일치
  if (tid) {
    const match = devices.find(d => d.tracker_id && d.tracker_id.toLowerCase() === tid)
    if (match) return match
  }

  return null
}

export interface PointOwnerHint {
  /** 기기 토큰으로 수신 시 확정된 소유자 */
  user_id?: string | null
  /** 기기 토큰으로 수신 시 확정된 기기(user_devices.id) */
  user_device_id?: string | null
}

/**
 * 좌표의 소유자 결정
 * 1. 기기 토큰으로 수신된 좌표: 저장된 기기·소유자 (휴대폰이 보낸 이름은 무시)
 * 2. 공용 토큰·OCI 중계기 좌표: username/deviceId/TID 매칭
 * 3. 매칭 실패: null — 동기화한 사람에게 붙이지 않고 미확인으로 남긴다
 */
export function resolvePointOwner<D extends MatchableDevice & { id: string, user_id: string }>(
  pt: PointOwnerHint,
  identity: PointIdentity,
  devices: D[]
): { device: D | null, userId: string } | null {
  if (pt.user_device_id || pt.user_id) {
    const device = pt.user_device_id ? devices.find(d => d.id === pt.user_device_id) || null : null
    const userId = pt.user_id || device?.user_id
    if (userId) return { device: device && device.user_id === userId ? device : null, userId }
  }
  const matched = findMatchingDevice(identity, devices)
  return matched ? { device: matched, userId: matched.user_id } : null
}

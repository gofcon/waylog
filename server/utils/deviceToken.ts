import { randomBytes } from 'node:crypto'
import type { WaylogQueryRunner } from './db'

/**
 * 기기별 OwnTracks 수신 토큰
 * - 기기(user_devices) 한 대마다 하나. 수신 시 토큰으로 기기·소유자를 확정하므로
 *   휴대폰이 보낸 username/deviceId 로 다른 사람을 흉내 낼 수 없다.
 * - QR·.otrc 를 다시 보여줘야 하므로 평문 저장 (공용 토큰과 동일한 취급)
 */
export const DEVICE_TOKEN_PREFIX = 'dv_'

export function generateDeviceIngestToken(): string {
  return `${DEVICE_TOKEN_PREFIX}${randomBytes(24).toString('hex')}`
}

export interface IngestDevice {
  id: string
  user_id: string
  organization_id: string | null
  owntracks_username: string | null
  device_id: string | null
  tracker_id: string | null
}

export function looksLikeDeviceToken(token: string): boolean {
  return token.startsWith(DEVICE_TOKEN_PREFIX) && token.length === DEVICE_TOKEN_PREFIX.length + 48
}

export async function findDeviceByIngestToken(db: WaylogQueryRunner, token: string): Promise<IngestDevice | null> {
  if (!looksLikeDeviceToken(token)) return null
  return (await db.get<IngestDevice>(
    `SELECT id, user_id, organization_id, owntracks_username, device_id, tracker_id
     FROM user_devices WHERE ingest_token = ? LIMIT 1`,
    [token]
  )) || null
}

/** 토큰이 없으면 발급, regenerate 면 새로 발급해 저장 후 반환 */
export async function ensureDeviceIngestToken(
  db: WaylogQueryRunner,
  deviceId: string,
  options: { regenerate?: boolean } = {}
): Promise<string> {
  if (!options.regenerate) {
    const row = await db.get<{ ingest_token: string | null }>('SELECT ingest_token FROM user_devices WHERE id = ?', [deviceId])
    if (row?.ingest_token) return row.ingest_token
  }
  const token = generateDeviceIngestToken()
  await db.run('UPDATE user_devices SET ingest_token = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [token, deviceId])
  return token
}

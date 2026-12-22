import { randomBytes } from 'node:crypto'
import type { WaylogDb } from './db'
import { openSecret } from './secretBox'

/** gsync 의 오류 코드 → 사용자에게 보일 문장 */
export function gsyncErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'LINK_CODE_INVALID': return '연결 코드가 틀렸거나 이미 쓴 코드입니다. gsync 에서 새 코드를 만들어 주세요.'
    case 'INVALID_TOKEN': return 'gsync 에서 연결이 끊겼습니다. 새 연결 코드로 다시 연결해 주세요.'
    case 'HTTPS_REQUIRED': case 'PRIVATE_HOST': case 'INVALID_URL':
      return 'gsync 가 이 GLog 주소로 알림을 보낼 수 없습니다. 인터넷에서 열리는 https 주소의 GLog 에서 연결해 주세요.'
    default: return `gsync 연결에 실패했습니다.${code ? ` (${code})` : ''}`
  }
}

/** gsync 응답의 오류 코드 (apiError 형식: { data: { code } } 또는 { statusMessage }) */
export function gsyncErrorCode(err: unknown): string | undefined {
  const e = err as { data?: { code?: string, data?: { code?: string }, statusMessage?: string, message?: string }, statusCode?: number }
  return e?.data?.code || e?.data?.data?.code || e?.data?.statusMessage || e?.data?.message || (e?.statusCode ? `HTTP_${e.statusCode}` : undefined)
}

/** 이 사용자의 동기화 웹훅 토큰 (없으면 만들고, 꺼져 있으면 켬) */
export async function ensureSyncWebhookToken(db: WaylogDb, userId: string): Promise<string> {
  const row = await db.get<{ token: string }>('SELECT token FROM user_sync_webhooks WHERE user_id = ?', [userId])
  if (row?.token) {
    await db.run('UPDATE user_sync_webhooks SET enabled = 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?', [userId])
    return row.token
  }
  const token = `glog_sy_${randomBytes(18).toString('hex')}`
  await db.run('INSERT INTO user_sync_webhooks (user_id, token, enabled) VALUES (?, ?, 1)', [userId, token])
  return token
}

/** 연결을 끊을 때 gsync 쪽 연결도 지움 (실패해도 계속) */
export async function unlinkGsync(row: { gsync_url: string | null, gsync_token_enc: string | null } | undefined): Promise<void> {
  const token = row?.gsync_token_enc ? openSecret(row.gsync_token_enc) : null
  if (!row?.gsync_url || !token) return
  try {
    await $fetch(`${row.gsync_url}/api/app-link`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, timeout: 10000 })
  } catch (err: unknown) {
    console.warn('[gsync] 연결 끊기 실패:', gsyncErrorCode(err))
  }
}

/** 관리자가 정한 gsync 주소 (설정 gsync_url, 없으면 환경변수 GSYNC_URL). 없으면 null */
export async function getGsyncServerUrl(db: WaylogDb): Promise<string | null> {
  const row = await db.get<{ value: string }>('SELECT value FROM settings WHERE key = \'gsync_url\'')
  const raw = (row?.value || process.env.GSYNC_URL || '').trim().replace(/\/+$/, '')
  return /^https:\/\/[^\s/]+$/i.test(raw) || (process.env.NODE_ENV !== 'production' && /^http:\/\/[^\s/]+$/i.test(raw)) ? raw : null
}

/** gsync 로 연결한 저장소인지 (동기화 웹훅 주소가 gsync 에 등록돼 있음) */
export async function isGsyncLinked(db: WaylogDb, userId: string): Promise<boolean> {
  const row = await db.get<{ gsync_url: string | null }>('SELECT gsync_url FROM user_storages WHERE user_id = ?', [userId])
  return Boolean(row?.gsync_url)
}

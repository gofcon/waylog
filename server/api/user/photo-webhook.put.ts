import { randomBytes } from 'node:crypto'
import { getDb } from '../../utils/db'
import { requireAuthSession } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { webhookToggleSchema } from '#shared/schemas/settings'

function generatePersonalPhotoToken(): string {
  return `glog_ph_${randomBytes(18).toString('hex')}`
}

/**
 * 현재 로그인 사용자의 iOS 단축어 / 자동화용 개인 사진 업로드 웹훅 토큰 발급·재발급·ON/OFF
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id

  const body = await readBodyWith(event, webhookToggleSchema)

  const db = await getDb()
  const existing = await db.get<{
    token: string
    enabled: number
    last_received_at?: string | null
    received_count?: number | null
  }>(
    'SELECT token, enabled, last_received_at, received_count FROM user_photo_webhooks WHERE user_id = ?',
    [userId]
  )

  const token = (!existing || body?.regenerate)
    ? generatePersonalPhotoToken()
    : existing.token

  const enabled = body?.enabled === undefined
    ? (existing ? Number(existing.enabled) === 1 : true)
    : Boolean(body.enabled)
  const enabledInt = enabled ? 1 : 0

  await db.run(
    `INSERT INTO user_photo_webhooks (user_id, token, enabled, updated_at)
     VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       token = excluded.token,
       enabled = excluded.enabled,
       updated_at = CURRENT_TIMESTAMP`,
    [userId, token, enabledInt]
  )

  return {
    success: true,
    webhookConfigured: true,
    webhookToken: token,
    webhookEnabled: enabled,
    webhookLastReceivedAt: existing?.last_received_at || null,
    webhookReceivedCount: Number(existing?.received_count || 0)
  }
})

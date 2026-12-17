import { randomBytes } from 'node:crypto'
import { getDb } from '../../utils/db'
import { requireAuthSession } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { webhookToggleSchema } from '#shared/schemas/settings'

function generatePersonalExpenseToken(): string {
  return `glog_exp_${randomBytes(18).toString('hex')}`
}

/**
 * 현재 로그인 사용자의 개인 결제/Pay 푸시 웹훅 토큰 발급·재발급 및 사용 여부(ON/OFF) 저장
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
    'SELECT token, enabled, last_received_at, received_count FROM user_expense_webhooks WHERE user_id = ?',
    [userId]
  )

  const token = (!existing || body?.regenerate)
    ? generatePersonalExpenseToken()
    : existing.token

  const enabled = body?.enabled === undefined
    ? (existing ? Number(existing.enabled) === 1 : true)
    : Boolean(body.enabled)
  const enabledInt = enabled ? 1 : 0

  await db.run(
    `INSERT INTO user_expense_webhooks (user_id, token, enabled, updated_at)
     VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       token = excluded.token,
       enabled = excluded.enabled,
       updated_at = CURRENT_TIMESTAMP`,
    [userId, token, enabledInt]
  )

  return {
    success: true,
    configured: true,
    token,
    enabled,
    lastReceivedAt: existing?.last_received_at || null,
    receivedCount: Number(existing?.received_count || 0)
  }
})

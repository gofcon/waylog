import { getDb } from '../../utils/db'
import { resolveLocationActor } from '../../utils/security'

/**
 * 현재 로그인 사용자의 개인 결제/Pay 푸시 웹훅 상태 조회
 */
export default defineEventHandler(async (event) => {
  const [db, actor] = await Promise.all([
    getDb(),
    resolveLocationActor(event)
  ])

  if (!actor.isAuthenticated || !actor.userId) {
    return {
      isAuthenticated: false,
      configured: false,
      token: '',
      enabled: false,
      lastReceivedAt: null,
      receivedCount: 0
    }
  }

  const row = await db.get<{
    token: string
    enabled: number
    last_received_at?: string | null
    received_count?: number | null
  }>(
    'SELECT token, enabled, last_received_at, received_count FROM user_expense_webhooks WHERE user_id = ?',
    [actor.userId]
  )

  return {
    isAuthenticated: true,
    configured: Boolean(row?.token),
    token: row?.token || '',
    enabled: row ? Number(row.enabled) === 1 : false,
    lastReceivedAt: row?.last_received_at || null,
    receivedCount: Number(row?.received_count || 0)
  }
})

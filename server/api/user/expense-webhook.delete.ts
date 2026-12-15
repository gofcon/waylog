import { getDb } from '../../utils/db'
import { requireAuthSession } from '../../utils/security'

/**
 * 현재 로그인 사용자의 개인 결제/Pay 푸시 웹훅 삭제(연동 해제)
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()

  await db.run('DELETE FROM user_expense_webhooks WHERE user_id = ?', [session.user.id])

  return {
    success: true,
    configured: false,
    token: '',
    enabled: false,
    lastReceivedAt: null,
    receivedCount: 0
  }
})

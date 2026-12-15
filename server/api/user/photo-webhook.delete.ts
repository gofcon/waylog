import { getDb } from '../../utils/db'
import { requireAuthSession } from '../../utils/security'

/**
 * 현재 로그인 사용자의 개인 사진 자동 업로드 웹훅 삭제(연동 해제)
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()

  await db.run('DELETE FROM user_photo_webhooks WHERE user_id = ?', [session.user.id])

  return {
    success: true,
    webhookConfigured: false,
    webhookToken: '',
    webhookEnabled: false,
    webhookLastReceivedAt: null,
    webhookReceivedCount: 0
  }
})

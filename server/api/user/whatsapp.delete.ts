import { getDb } from '../../utils/db'
import { requireAuthSession } from '../../utils/security'

/**
 * 현재 로그인 사용자의 개인 WhatsApp 번호 연동 해제
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()

  await db.run('DELETE FROM user_whatsapp_links WHERE user_id = ?', [session.user.id])

  return {
    success: true,
    linked: false,
    phoneNumber: '',
    enabled: false
  }
})

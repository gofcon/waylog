import { getDb } from '../../utils/db'
import { requireAuthSession } from '../../utils/security'

/**
 * 현재 로그인 사용자의 Telegram 채팅 연결 해제 (고정 link_code는 유지하고 chat_id만 초기화)
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id
  const db = await getDb()

  await db.run(
    `UPDATE user_telegram_links
     SET chat_id = NULL, telegram_username = NULL, telegram_first_name = NULL, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ?`,
    [userId]
  )

  return { success: true }
})

import { getDb } from '../../utils/db'
import { toSyncWebhookState } from '../../utils/syncWebhook'

/** 현재 로그인 사용자의 동기화 웹훅 삭제 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  await db.run('DELETE FROM user_sync_webhooks WHERE user_id = ?', [session.user.id])
  return toSyncWebhookState(null)
})

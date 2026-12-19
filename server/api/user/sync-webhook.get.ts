import { getDb } from '../../utils/db'
import { toSyncWebhookState, type SyncWebhookRow } from '../../utils/syncWebhook'

/** 현재 로그인 사용자의 동기화 웹훅 상태 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  return toSyncWebhookState(await db.get<SyncWebhookRow>('SELECT * FROM user_sync_webhooks WHERE user_id = ?', [session.user.id]))
})

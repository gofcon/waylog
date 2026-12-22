import { getDb } from '../../utils/db'
import { isGsyncLinked } from '../../utils/gsyncLink'
import { toSyncWebhookState } from '../../utils/syncWebhook'

/** 현재 로그인 사용자의 동기화 웹훅 삭제 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  if (await isGsyncLinked(db, session.user.id)) {
    throw createError({ statusCode: 409, statusMessage: 'gsync 가 이 주소로 알림을 보내고 있어 삭제할 수 없습니다. 개인 저장소에서 gsync 연결을 해제한 뒤 삭제해 주세요.' })
  }
  await db.run('DELETE FROM user_sync_webhooks WHERE user_id = ?', [session.user.id])
  return toSyncWebhookState(null)
})

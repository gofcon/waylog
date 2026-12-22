import { randomBytes } from 'node:crypto'
import { webhookToggleSchema } from '#shared/schemas/settings'
import { getDb } from '../../utils/db'
import { isGsyncLinked } from '../../utils/gsyncLink'
import { toSyncWebhookState, type SyncWebhookRow } from '../../utils/syncWebhook'
import { readBodyWith } from '../../utils/validation'

/** 현재 로그인 사용자의 동기화 웹훅 토큰 발급·재발급·ON/OFF */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id
  const body = await readBodyWith(event, webhookToggleSchema)
  const db = await getDb()
  const find = () => db.get<SyncWebhookRow>('SELECT * FROM user_sync_webhooks WHERE user_id = ?', [userId])

  const existing = await find()
  if (existing && (body.regenerate || body.enabled === false) && await isGsyncLinked(db, userId)) {
    throw createError({ statusCode: 409, statusMessage: 'gsync 가 이 주소로 알림을 보내고 있어 재발급하거나 끌 수 없습니다. 개인 저장소에서 gsync 연결을 해제한 뒤 바꿔 주세요.' })
  }
  const token = !existing || body.regenerate ? `glog_sy_${randomBytes(18).toString('hex')}` : existing.token
  const enabled = body.enabled ?? (existing ? Number(existing.enabled) === 1 : true)
  await db.run(
    `INSERT INTO user_sync_webhooks (user_id, token, enabled) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET token = excluded.token, enabled = excluded.enabled, updated_at = CURRENT_TIMESTAMP`,
    [userId, token, enabled ? 1 : 0]
  )
  return toSyncWebhookState(await find())
})

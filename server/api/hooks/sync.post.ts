import { apiError } from '../../utils/apiError'
import { getDb } from '../../utils/db'
import { processSyncWebhook } from '../../utils/syncWebhook'
import { resolveSyncWebhookSources } from '../../utils/syncWebhookSources'

/**
 * 동기화 알림 웹훅 (POST /api/hooks/sync?token=glog_sy_...)
 * - 다른 앱이 "새 데이터가 들어왔다"고 호출하면 그 사용자의 동기화를 실행 (데이터 자체는 받지 않음)
 * - 토큰: ?token= · Authorization: Bearer · X-Webhook-Token
 * - ?source=gps|photos|timeline 으로 한정 (없으면 본문의 파일 경로로 판단, 그것도 없으면 전부)
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const authHeader = getHeader(event, 'authorization') || ''
  const token = (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '')
    || (getHeader(event, 'x-webhook-token') || '').trim()
    || (typeof query.token === 'string' ? query.token.trim() : '')
  if (!token) throw apiError(401, 'UNAUTHORIZED', '웹훅 토큰이 필요합니다.')

  const db = await getDb()
  const webhook = await db.get<{ user_id: string, enabled: number }>(
    'SELECT user_id, enabled FROM user_sync_webhooks WHERE token = ?',
    [token]
  )
  if (!webhook) throw apiError(401, 'UNAUTHORIZED', '유효하지 않은 웹훅 토큰입니다.')
  if (Number(webhook.enabled) !== 1) {
    throw createError({ statusCode: 403, statusMessage: '사용자가 동기화 웹훅을 일시 중지했습니다.' })
  }

  const sources = resolveSyncWebhookSources(query.source, await readBody(event).catch(() => null))
  if (!sources) throw apiError(400, 'INVALID_INPUT', 'source 는 gps, photos, timeline 중에서 지정해 주세요.')

  const results = await processSyncWebhook(db, webhook.user_id, sources)
  if (!results) {
    setResponseStatus(event, 202)
    return { success: true, queued: true }
  }
  const steps = Object.values(results)
  if (steps.length > 0 && steps.every(s => s.status === 'failed')) {
    // 보낸 쪽이 재시도할 수 있게 실패로 응답
    setResponseStatus(event, 502)
    return { success: false, results }
  }
  return { success: true, results }
})

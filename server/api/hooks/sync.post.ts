import { apiError } from '../../utils/apiError'
import { getDb } from '../../utils/db'
import { verifyGsyncSignature } from '../../utils/gsyncSignature'
import { openSecret } from '../../utils/secretBox'
import { runInBackground } from '../../utils/runInBackground'
import { drainSyncWebhook, enqueueSyncWebhook, recordSyncWebhookTest } from '../../utils/syncWebhook'
import { isTestNotification, resolveSyncWebhookSources } from '../../utils/syncWebhookSources'
import { getUserStorageRow } from '../../utils/userStorage'
import { joinStorageFolderList } from '#shared/utils/storageFolders'

/**
 * 동기화 알림 웹훅 (POST /api/hooks/sync?token=glog_sy_...)
 * - 다른 앱이 "새 데이터가 들어왔다"고 호출하면 그 사용자의 동기화를 실행 (데이터 자체는 받지 않음)
 * - 바로 성공으로 응답하고 동기화는 뒤에서 실행 (결과는 설정 화면에서 확인)
 * - 시험 알림(isTestNotification)은 동기화 없이 성공만 응답
 * - 토큰: ?token= · Authorization: Bearer · X-Webhook-Token
 * - gsync 연결 코드로 등록했으면 X-Gsync-Signature 서명도 확인 (틀리면 401)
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

  const storageRow = await getUserStorageRow(db, webhook.user_id)
  const raw = (await readRawBody(event, 'utf8').catch(() => undefined)) || ''
  const signature = getHeader(event, 'x-gsync-signature')
  if (signature) {
    const secret = storageRow?.gsync_secret_enc ? openSecret(storageRow.gsync_secret_enc) : null
    if (secret && !verifyGsyncSignature(secret, getHeader(event, 'x-gsync-timestamp'), raw, signature)) {
      throw apiError(401, 'UNAUTHORIZED', 'gsync 서명이 맞지 않습니다.')
    }
  }
  const body = parseJsonBody(raw)
  if (isTestNotification(query.test, getHeader(event, 'x-github-event'), body)) {
    await recordSyncWebhookTest(db, webhook.user_id)
    return { success: true, test: true }
  }

  const folders = storageRow
    ? {
        track: joinStorageFolderList(storageRow.root_folder, storageRow.track_folder, { allowEmpty: true }),
        timeline: joinStorageFolderList(storageRow.root_folder, storageRow.timeline_folder),
        photos: joinStorageFolderList(storageRow.root_folder, storageRow.photos_folder),
        memos: joinStorageFolderList(storageRow.root_folder, storageRow.memos_folder)
      }
    : undefined
  const sources = resolveSyncWebhookSources(query.source, body, folders)
  if (!sources) throw apiError(400, 'INVALID_INPUT', 'source 는 track, gps, photos, timeline, memos 중에서 지정해 주세요.')
  if (sources.length === 0) return { success: true, accepted: [] }

  await enqueueSyncWebhook(db, webhook.user_id, sources)
  await runInBackground('sync webhook', () => drainSyncWebhook(db, webhook.user_id))
  return { success: true, accepted: sources }
})

function parseJsonBody(raw: string): unknown {
  try {
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

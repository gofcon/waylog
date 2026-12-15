import { getDb } from '../../utils/db'
import { resolveUserS3PhotoPrefix } from '../../utils/photoStorage'
import { getS3Config } from '../../utils/s3Client'
import { resolveLocationActor } from '../../utils/security'

/**
 * 현재 로그인 사용자의 공용 R2/S3 자동 생성 Prefix, 연결된 클라우드 사진 현황,
 * 및 iOS 단축어 자동 업로드용 개인 사진 웹훅 상태 조회
 */
export default defineEventHandler(async (event) => {
  const [db, actor] = await Promise.all([
    getDb(),
    resolveLocationActor(event)
  ])
  const s3 = getS3Config()

  let endpointHost = ''
  if (s3?.endpoint) {
    try {
      endpointHost = new URL(s3.endpoint).host
    } catch {
      endpointHost = ''
    }
  }

  if (!actor.isAuthenticated || !actor.userId) {
    return {
      isAuthenticated: false,
      s3Configured: Boolean(s3),
      bucket: s3?.bucket || '',
      endpointHost,
      region: s3?.region || '',
      userPrefix: '',
      linkedS3PhotoCount: 0,
      webhookConfigured: false,
      webhookToken: '',
      webhookEnabled: false,
      webhookLastReceivedAt: null,
      webhookReceivedCount: 0
    }
  }

  const userPrefix = await resolveUserS3PhotoPrefix(db, actor.userId)
  const [countRow, webhookRow] = await Promise.all([
    db.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt
       FROM event_photos
       WHERE COALESCE(storage_type, 'local_upload') IN ('s3', 's3_ref')
         AND file_path LIKE ?`,
      [`${userPrefix}%`]
    ),
    db.get<{
      token: string
      enabled: number
      last_received_at?: string | null
      received_count?: number | null
    }>(
      'SELECT token, enabled, last_received_at, received_count FROM user_photo_webhooks WHERE user_id = ?',
      [actor.userId]
    )
  ])

  return {
    isAuthenticated: true,
    s3Configured: Boolean(s3),
    bucket: s3?.bucket || '',
    endpointHost,
    region: s3?.region || '',
    userPrefix,
    linkedS3PhotoCount: Number(countRow?.cnt || 0),
    webhookConfigured: Boolean(webhookRow?.token),
    webhookToken: webhookRow?.token || '',
    webhookEnabled: webhookRow ? Number(webhookRow.enabled) === 1 : false,
    webhookLastReceivedAt: webhookRow?.last_received_at || null,
    webhookReceivedCount: Number(webhookRow?.received_count || 0)
  }
})

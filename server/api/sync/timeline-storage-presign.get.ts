import { getS3Config, presignS3Url } from '../../utils/s3Client';
import {
  DEFAULT_TIMELINE_STORAGE_KEY,
  isLocalFilePath,
  resolveTimelineStoragePath,
  resolveTimelineSyncActor,
  sanitizeS3ObjectKey
} from '../../utils/timelineIngest';

/**
 * Automate / 외부 스크립트가 S3/R2 저장소에 Timeline.json을 직접 PUT 업로드할 수 있도록
 * 사용자별 경로(timeline/{userId}/latest.json)의 AWS SigV4 Pre-signed PUT URL을 발급합니다.
 *
 * 사용 예시 (Automate):
 * 1) GET /api/sync/timeline-storage-presign?token=<보안토큰>&user=<가입이메일>
 * 2) 응답의 uploadUrl로 Timeline.json 파일을 PUT 업로드
 * 3) POST /api/sync/timeline-storage?token=<보안토큰>&user=<가입이메일>&days=7 호출로 DB 동기화
 */
export default defineEventHandler(async (event) => {
  const db = await getDb();
  const actor = await resolveTimelineSyncActor(event, db);

  const s3 = getS3Config();
  if (!s3) {
    throw createError({
      statusCode: 503,
      statusMessage: 'S3/R2 스토리지 환경변수(S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)가 설정되지 않았습니다.'
    });
  }

  const query = getQuery(event);
  let rawKey = typeof query.key === 'string' ? query.key.trim() : '';

  if (!rawKey) {
    const row = await db.get<{ value?: string }>(
      "SELECT value FROM settings WHERE key = 'timeline_storage_key'"
    );
    rawKey = row?.value?.trim() || DEFAULT_TIMELINE_STORAGE_KEY;
  }

  if (isLocalFilePath(rawKey)) {
    throw createError({
      statusCode: 400,
      statusMessage: '저장소 경로가 로컬 PC 경로로 설정되어 있습니다. S3/R2 업로드용 객체 키(예: timeline/{userId}/latest.json)를 지정해주세요.'
    });
  }

  const expandedKey = resolveTimelineStoragePath(rawKey, actor);
  const objectKey = sanitizeS3ObjectKey(expandedKey);
  const expiresIn = 900; // 15분 유효
  const uploadUrl = presignS3Url(s3, 'PUT', objectKey, { expiresIn });

  return {
    success: true,
    bucket: s3.bucket,
    userId: actor.userId,
    objectKey,
    uploadUrl,
    method: 'PUT',
    contentType: 'application/json',
    expiresIn
  };
});

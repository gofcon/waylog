import fs from 'node:fs';
import {
  parseGoogleTimelineSegments,
  summarizeTimelineEntries
} from '#shared/utils/timelineParser.mjs';
import { getTodayKst, isValidDateStr } from '#shared/utils/date';
import { getS3Config, getS3ObjectText } from '../../utils/s3Client';
import {
  DEFAULT_TIMELINE_STORAGE_KEY,
  ingestTimelineEntries,
  isLocalFilePath,
  resolveTimelineStoragePath,
  resolveTimelineSyncActor,
  sanitizeS3ObjectKey
} from '../../utils/timelineIngest';

function subtractDays(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(ms)) return dateStr;
  return new Date(ms - days * 86400 * 1000).toISOString().slice(0, 10);
}

/**
 * S3/R2 오브젝트 스토리지(또는 로컬 PC 지정 경로)에 저장된 Google Timeline JSON 파일을 읽어
 * 지정 기간의 방문/이동 기록을 DB에 동기화합니다.
 * - 웹 UI [저장소에서 동기화] 버튼과 Automate 자동 호출(보안 토큰 인증)을 모두 지원합니다.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const body = (await readBody(event).catch(() => ({}))) || {};

  const db = await getDb();
  const actor = await resolveTimelineSyncActor(event, db, {
    bodyToken: typeof body.token === 'string' ? body.token : undefined,
    bodyUser: typeof body.user === 'string'
      ? body.user
      : (typeof body.email === 'string' ? body.email : (typeof body.userId === 'string' ? body.userId : undefined))
  });

  // 1. 저장소 경로 확인 (요청 우선 → 설정 timeline_storage_key → 기본값 timeline/{userId}/latest.json)
  let rawTemplate = typeof body.storageKey === 'string' && body.storageKey.trim()
    ? body.storageKey.trim()
    : (typeof query.key === 'string' && query.key.trim() ? query.key.trim() : '');

  if (!rawTemplate) {
    const row = await db.get<{ value?: string }>(
      "SELECT value FROM settings WHERE key = 'timeline_storage_key'"
    );
    rawTemplate = row?.value?.trim() || DEFAULT_TIMELINE_STORAGE_KEY;
  }

  const rawPath = resolveTimelineStoragePath(rawTemplate, actor);

  // 2. 파일 내용 읽기 (로컬 절대경로 vs S3/R2 객체)
  let rawText = '';
  let fileSizeBytes = 0;
  let lastModified: string | null = null;
  let sourceType: 's3' | 'local' = 's3';
  let resolvedPath = rawPath;

  if (isLocalFilePath(rawPath)) {
    if (db.isVercel) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Vercel 클라우드 환경에서는 로컬 PC 경로를 읽을 수 없습니다. S3/R2 객체 경로(예: timeline/latest.json)를 입력해주세요.'
      });
    }
    if (!fs.existsSync(rawPath)) {
      throw createError({
        statusCode: 404,
        statusMessage: `지정된 로컬 파일을 찾을 수 없습니다: ${rawPath}`
      });
    }
    const stat = fs.statSync(rawPath);
    if (!stat.isFile()) {
      throw createError({
        statusCode: 400,
        statusMessage: `파일 경로를 지정해주세요 (폴더 불가): ${rawPath}`
      });
    }
    rawText = fs.readFileSync(rawPath, 'utf8');
    fileSizeBytes = stat.size;
    lastModified = stat.mtime.toISOString();
    sourceType = 'local';
  } else {
    const s3 = getS3Config();
    if (!s3) {
      throw createError({
        statusCode: 503,
        statusMessage: 'S3/R2 스토리지 환경변수(S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)가 설정되지 않았습니다.'
      });
    }
    const objectKey = sanitizeS3ObjectKey(rawPath);
    resolvedPath = objectKey;
    const obj = await getS3ObjectText(s3, objectKey);
    rawText = obj.text;
    fileSizeBytes = obj.sizeBytes;
    lastModified = obj.lastModified;
    sourceType = 's3';
  }

  // 3. JSON 파싱
  let jsonData: unknown;
  try {
    jsonData = JSON.parse(rawText);
  } catch (err: any) {
    throw createError({
      statusCode: 400,
      statusMessage: `저장소의 파일이 유효한 JSON 형식이 아닙니다: ${err?.message || '파싱 오류'}`
    });
  }

  const allEntries = parseGoogleTimelineSegments(jsonData);
  const fileSummary = summarizeTimelineEntries(allEntries);

  if (allEntries.length === 0) {
    return {
      success: true,
      storageKey: resolvedPath,
      sourceType,
      fileSizeBytes,
      lastModified,
      totalInFile: 0,
      totalMatched: 0,
      processedCount: 0,
      importedCount: 0,
      skippedCount: 0,
      offset: 0,
      nextOffset: 0,
      hasMore: false,
      minDate: '',
      maxDate: '',
      message: '저장소 파일에서 가져올 수 있는 Google Timeline 항목을 찾지 못했습니다.'
    };
  }

  // 4. 날짜 필터링 (date | fromDate/toDate | days | 전체)
  const targetDate = String(body.date || query.date || '').trim();
  let fromDate = String(body.fromDate || query.fromDate || '').trim();
  let toDate = String(body.toDate || query.toDate || '').trim();
  const rawDays = body.days ?? query.days;
  const days = rawDays !== undefined && rawDays !== null && rawDays !== '' && rawDays !== 'all'
    ? Number(rawDays)
    : null;

  if (targetDate && !isValidDateStr(targetDate)) {
    throw createError({ statusCode: 400, statusMessage: 'date 형식이 올바르지 않습니다. (YYYY-MM-DD)' });
  }
  if (fromDate && !isValidDateStr(fromDate)) {
    throw createError({ statusCode: 400, statusMessage: 'fromDate 형식이 올바르지 않습니다. (YYYY-MM-DD)' });
  }
  if (toDate && !isValidDateStr(toDate)) {
    throw createError({ statusCode: 400, statusMessage: 'toDate 형식이 올바르지 않습니다. (YYYY-MM-DD)' });
  }

  if (!targetDate && !fromDate && !toDate && days !== null && Number.isFinite(days) && days > 0) {
    const anchor = fileSummary.maxDate || getTodayKst();
    toDate = anchor;
    fromDate = subtractDays(anchor, Math.max(0, Math.round(days) - 1));
  }

  const matchedEntries = allEntries.filter((e) => {
    if (targetDate) return e.journalDate === targetDate;
    if (fromDate && e.journalDate < fromDate) return false;
    if (toDate && e.journalDate > toDate) return false;
    return true;
  });

  // 5. 청크 분할 처리 (대량 동기화 시 서버리스 타임아웃 방지)
  const offset = Math.max(0, Math.floor(Number(body.offset ?? query.offset ?? 0) || 0));
  const requestedLimit = Number(body.limit ?? query.limit ?? 100);
  const limit = Math.max(10, Math.min(200, Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.floor(requestedLimit) : 100));

  const slice = matchedEntries.slice(offset, offset + limit);
  const nextOffset = offset + slice.length;
  const hasMore = nextOffset < matchedEntries.length;

  const skipGeocode = Boolean(body.skipGeocode ?? (query.skipGeocode === 'true'));
  const kakaoApiKey = skipGeocode ? undefined : await getKakaoApiKey();

  const { importedCount, skippedCount } = await ingestTimelineEntries(db, slice, {
    kakaoApiKey,
    sessionUserId: actor.userId,
    skipGeocode
  });

  const periodLabel = targetDate
    ? targetDate
    : (fromDate || toDate ? `${fromDate || fileSummary.minDate} ~ ${toDate || fileSummary.maxDate}` : '전체 기간');

  return {
    success: true,
    storageKey: resolvedPath,
    sourceType,
    fileSizeBytes,
    lastModified,
    totalInFile: allEntries.length,
    totalMatched: matchedEntries.length,
    processedCount: slice.length,
    importedCount,
    skippedCount,
    offset,
    nextOffset,
    hasMore,
    minDate: fileSummary.minDate,
    maxDate: fileSummary.maxDate,
    message: `저장소(${resolvedPath}) 동기화 완료 [${periodLabel}]: 신규 ${importedCount}건 추가, 중복 ${skippedCount}건 건너뜀 (파일 총 ${allEntries.length.toLocaleString()}건).`
  };
});

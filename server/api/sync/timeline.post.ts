import {
  parseGoogleTimelineSegments,
  type ParsedTimelineEntry
} from '#shared/utils/timelineParser.mjs';
import { ingestTimelineEntries } from '../../utils/timelineIngest';

function sanitizePreparsedEntries(rawEntries: unknown[]): ParsedTimelineEntry[] {
  const result: ParsedTimelineEntry[] = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const kind = e.kind === 'activity' ? 'activity' : 'visit';
    const journalDate = typeof e.journalDate === 'string' ? e.journalDate.trim() : '';
    const timestamp = typeof e.timestamp === 'string' ? e.timestamp.trim() : '';
    if (!journalDate || !timestamp) continue;

    const lat = typeof e.lat === 'number' && Number.isFinite(e.lat) ? e.lat : null;
    const lng = typeof e.lng === 'number' && Number.isFinite(e.lng) ? e.lng : null;
    const title = typeof e.title === 'string' && e.title.trim() ? e.title.trim() : (kind === 'visit' ? '방문 장소' : '이동');
    const description = typeof e.description === 'string' ? e.description : '';
    const metadata = e.metadata && typeof e.metadata === 'object' ? (e.metadata as Record<string, unknown>) : {};

    result.push({
      kind,
      journalDate,
      timestamp,
      title,
      description,
      lat,
      lng,
      metadata
    });
  }
  return result;
}

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const rawEntries = Array.isArray(body?.entries) ? body.entries : null;
  const rawData = body?.data;
  const targetDate = typeof body?.date === 'string' ? body.date.trim() : '';
  const fromDate = typeof body?.fromDate === 'string' ? body.fromDate.trim() : '';
  const toDate = typeof body?.toDate === 'string' ? body.toDate.trim() : '';
  const skipGeocode = Boolean(body?.skipGeocode);

  let parsedEntries: ParsedTimelineEntry[] = [];

  if (rawEntries) {
    parsedEntries = sanitizePreparsedEntries(rawEntries);
  } else {
    if (!rawData) {
      throw createError({ statusCode: 400, statusMessage: 'JSON data or entries array is required' });
    }

    let jsonData: unknown = rawData;
    if (typeof rawData === 'string') {
      try {
        jsonData = JSON.parse(rawData);
      } catch (err: any) {
        throw createError({ statusCode: 400, statusMessage: `유효하지 않은 JSON 포맷입니다: ${err.message}` });
      }
    }

    parsedEntries = parseGoogleTimelineSegments(jsonData, {
      targetDate,
      fromDate,
      toDate
    });
  }

  if (parsedEntries.length === 0) {
    return {
      success: true,
      importedCount: 0,
      skippedCount: 0,
      message: '가져올 Google Timeline 항목이 없습니다.'
    };
  }

  const [db, kakaoApiKey, session] = await Promise.all([
    getDb(),
    skipGeocode ? Promise.resolve(undefined) : getKakaoApiKey(),
    getOptionalSession(event)
  ]);

  const { importedCount, skippedCount } = await ingestTimelineEntries(db, parsedEntries, {
    kakaoApiKey,
    sessionUserId: session?.user?.id || null,
    skipGeocode
  });

  return {
    success: true,
    importedCount,
    skippedCount,
    message: `Google Timeline 처리 완료: 신규 ${importedCount}개 추가, 중복 ${skippedCount}개 건너뜀.`
  };
});

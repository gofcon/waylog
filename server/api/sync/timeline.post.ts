import {
  generateTimelineEventId,
  parseGoogleTimelineSegments
} from '#shared/utils/timelineParser.mjs';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const rawData = body.data;
  const targetDate = typeof body.date === 'string' ? body.date.trim() : '';

  if (!rawData) {
    throw createError({ statusCode: 400, statusMessage: 'JSON data is required' });
  }

  let jsonData: unknown = rawData;
  if (typeof rawData === 'string') {
    try {
      jsonData = JSON.parse(rawData);
    } catch (err: any) {
      throw createError({ statusCode: 400, statusMessage: `유효하지 않은 JSON 포맷입니다: ${err.message}` });
    }
  }

  const parsedEntries = parseGoogleTimelineSegments(jsonData, targetDate);
  if (parsedEntries.length === 0) {
    return {
      success: true,
      importedCount: 0,
      skippedCount: 0,
      message: '가져올 Google Timeline 항목이 없습니다.'
    };
  }

  // 카카오 API 키 확인 (.env 우선) 및 현재 로그인 사용자 확인
  const kakaoApiKey = await getKakaoApiKey();
  const session = await getOptionalSession(event);
  const sessionUserId = session?.user?.id || null;

  // 역지오코딩을 트랜잭션 외부에서 선행 처리 (개인 커스텀 우선)
  const resolvedEntries = [];
  for (const entry of parsedEntries) {
    let title = entry.title;
    let description = entry.description;

    if (entry.kind === 'visit' && entry.lat != null && entry.lng != null) {
      try {
        const geo = await reverseGeocode(entry.lat, entry.lng, kakaoApiKey, sessionUserId);
        if (geo?.title) {
          title = geo.title;
          description = geo.address;
        }
      } catch {
        // fallback to semantic label
      }
    }

    const eventId = generateTimelineEventId('timeline', entry.timestamp, title, entry.lat, entry.lng);
    resolvedEntries.push({
      ...entry,
      eventId,
      title,
      description
    });
  }

  const db = await getDb();

  let importedCount = 0;
  let skippedCount = 0;

  await db.transaction(async (tx) => {
    for (const item of resolvedEntries) {
      await tx.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)', [item.journalDate, '', '']);
      const res = await tx.run(
        `
        INSERT OR IGNORE INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id)
        VALUES (?, ?, ?, 'timeline', 'location', ?, ?, null, ?, ?, ?, ?)
      `,
        [
          item.eventId,
          item.journalDate,
          item.timestamp,
          item.title,
          item.description,
          item.lat,
          item.lng,
          JSON.stringify(item.metadata),
          sessionUserId
        ]
      );
      if (res.changes > 0) importedCount++;
      else skippedCount++;
    }
  });

  return {
    success: true,
    importedCount,
    skippedCount,
    message: `Google Timeline 처리 완료: 신규 ${importedCount}개 추가, 중복 ${skippedCount}개 건너뜀.`
  };
});

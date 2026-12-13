import {
  generateTimelineEventId,
  parseGoogleTimelineSegments,
  type ParsedTimelineEntry
} from '#shared/utils/timelineParser.mjs';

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

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      await worker(items[idx]!, idx);
    }
  });
  await Promise.all(workers);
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
    // 클라이언트에서 사전 파싱·청크 분할된 엔트리 배열 직접 수신 (Vercel 4.5MB 제한 우회)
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

  // DB, 카카오 API 키(.env 우선), 현재 로그인 세션을 병렬 조회
  const [db, kakaoApiKey, session] = await Promise.all([
    getDb(),
    skipGeocode ? Promise.resolve(undefined) : getKakaoApiKey(),
    getOptionalSession(event)
  ]);
  const sessionUserId = session?.user?.id || null;

  // 역지오코딩: 동일 좌표(소수점 5자리) 중복 호출을 제거하고 동시성 5로 병렬 처리
  const resolvedEntries = new Array<{
    entry: ParsedTimelineEntry;
    eventId: string;
    title: string;
    description: string;
  }>(parsedEntries.length);

  const inFlightGeo = new Map<string, Promise<{ title: string; address: string } | null>>();

  const resolveCoord = (lat: number, lng: number) => {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    let promise = inFlightGeo.get(key);
    if (!promise) {
      promise = reverseGeocode(lat, lng, kakaoApiKey, sessionUserId)
        .then(geo => (geo?.title ? { title: geo.title, address: geo.address } : null))
        .catch(() => null);
      inFlightGeo.set(key, promise);
    }
    return promise;
  };

  await runWithConcurrency(parsedEntries, 5, async (entry, idx) => {
    let title = entry.title;
    let description = entry.description;

    if (!skipGeocode && entry.kind === 'visit' && entry.lat != null && entry.lng != null) {
      const geo = await resolveCoord(entry.lat, entry.lng);
      if (geo?.title) {
        title = geo.title;
        description = geo.address || description;
      }
    }

    const eventId = generateTimelineEventId('timeline', entry.timestamp, title, entry.lat, entry.lng);
    resolvedEntries[idx] = {
      entry,
      eventId,
      title,
      description
    };
  });

  // 1회 조회로 기존 중복 ID 파악 후 신규 항목만 단일 db.batch()로 고속 저장 (Turso HTTP RTT 최소화)
  const dedupedById = new Map<string, typeof resolvedEntries[number]>();
  for (const item of resolvedEntries) {
    if (!dedupedById.has(item.eventId)) {
      dedupedById.set(item.eventId, item);
    }
  }
  const uniqueIds = Array.from(dedupedById.keys());

  const existingIds = new Set<string>();
  const ID_CHECK_CHUNK = 100;
  for (let i = 0; i < uniqueIds.length; i += ID_CHECK_CHUNK) {
    const slice = uniqueIds.slice(i, i + ID_CHECK_CHUNK);
    const placeholders = slice.map(() => '?').join(',');
    const rows = await db.all<{ id: string }>(
      `SELECT id FROM timeline_events WHERE id IN (${placeholders})`,
      slice
    );
    for (const r of rows) {
      existingIds.add(r.id);
    }
  }

  const toInsert = Array.from(dedupedById.values()).filter(item => !existingIds.has(item.eventId));
  const importedCount = toInsert.length;
  const skippedCount = resolvedEntries.length - importedCount;

  if (toInsert.length > 0) {
    const uniqueDates = Array.from(new Set(toInsert.map(item => item.entry.journalDate)));
    const statements: { sql: string; args: any[] }[] = [];

    for (const d of uniqueDates) {
      statements.push({
        sql: 'INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)',
        args: [d, '', '']
      });
    }

    for (const item of toInsert) {
      statements.push({
        sql: `
          INSERT OR IGNORE INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id)
          VALUES (?, ?, ?, 'timeline', 'location', ?, ?, null, ?, ?, ?, ?)
        `,
        args: [
          item.eventId,
          item.entry.journalDate,
          item.entry.timestamp,
          item.title,
          item.description,
          item.entry.lat,
          item.entry.lng,
          JSON.stringify(item.entry.metadata),
          sessionUserId
        ]
      });
    }

    // Turso HTTP 배치 한도를 고려해 200문장 단위로 실행
    const BATCH_LIMIT = 200;
    for (let i = 0; i < statements.length; i += BATCH_LIMIT) {
      await db.batch(statements.slice(i, i + BATCH_LIMIT));
    }
  }

  return {
    success: true,
    importedCount,
    skippedCount,
    message: `Google Timeline 처리 완료: 신규 ${importedCount}개 추가, 중복 ${skippedCount}개 건너뜀.`
  };
});

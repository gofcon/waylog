import type { H3Event } from 'h3';
import {
  generateTimelineEventId,
  type ParsedTimelineEntry
} from '#shared/utils/timelineParser.mjs';
import type { WaylogDb } from './db';
import { getKakaoApiKey, reverseGeocode } from './geocoding';
import { getOptionalSession, getPrimaryAdminUserId, timingSafeTokenEqual } from './security';

export const DEFAULT_TIMELINE_STORAGE_KEY = 'timeline/latest.json';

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

/**
 * 파싱된 Google Timeline 엔트리 목록을 중복 제거 + 병렬 역지오코딩 + 단일 db.batch()로 저장합니다.
 */
export async function ingestTimelineEntries(
  db: WaylogDb,
  parsedEntries: ParsedTimelineEntry[],
  options: {
    sessionUserId?: string | null;
    kakaoApiKey?: string;
    skipGeocode?: boolean;
  } = {}
): Promise<{ importedCount: number; skippedCount: number }> {
  if (!parsedEntries || parsedEntries.length === 0) {
    return { importedCount: 0, skippedCount: 0 };
  }

  const skipGeocode = Boolean(options.skipGeocode);
  const sessionUserId = options.sessionUserId ?? null;
  const kakaoApiKey = skipGeocode
    ? undefined
    : (options.kakaoApiKey !== undefined ? options.kakaoApiKey : await getKakaoApiKey());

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

  // 1회 조회로 기존 중복 ID 파악 후 신규 항목만 db.batch()로 고속 저장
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

    const BATCH_LIMIT = 200;
    for (let i = 0; i < statements.length; i += BATCH_LIMIT) {
      await db.batch(statements.slice(i, i + BATCH_LIMIT));
    }
  }

  return { importedCount, skippedCount };
}

/**
 * S3 Object Key 정규화 (경로 역참조 방지)
 */
export function sanitizeS3ObjectKey(rawKey: string): string {
  const cleaned = rawKey.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..')) {
    throw createError({
      statusCode: 400,
      statusMessage: '올바르지 않은 저장소 경로입니다. (예: timeline/latest.json)'
    });
  }
  return cleaned;
}

/**
 * 로컬 파일 절대 경로 여부 판별 (Windows 드라이브 경로 C:\... 또는 POSIX /...)
 */
export function isLocalFilePath(rawPath: string): boolean {
  const trimmed = rawPath.trim();
  return /^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith('/');
}

/**
 * 세션 또는 Automate/웹훅 보안 토큰 인증 확인
 * - 웹 UI 로그인 세션이 있으면 통과
 * - 미로그인 상태(Automate HTTP 요청 등)에서는 OWNTRACKS_INGEST_TOKEN / owntracks_ingest_token / expense_webhook_token 중 일치 시 통과
 */
export async function resolveTimelineSyncActor(
  event: H3Event,
  db: WaylogDb,
  bodyToken?: string
): Promise<{ userId: string | null; via: 'session' | 'token' | 'local' }> {
  const session = await getOptionalSession(event);
  if (session?.user?.id) {
    return { userId: session.user.id, via: 'session' };
  }

  const query = getQuery(event);
  const authHeader = getHeader(event, 'authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const providedToken = String(
    bodyToken || query.token || getHeader(event, 'x-waylog-token') || bearerToken || ''
  ).trim();

  if (providedToken) {
    const settingRows = await db.all<{ key: string; value: string }>(
      "SELECT key, value FROM settings WHERE key IN ('owntracks_ingest_token', 'expense_webhook_token')"
    );
    const validTokens = [
      process.env.OWNTRACKS_INGEST_TOKEN?.trim(),
      process.env.EXPENSE_WEBHOOK_TOKEN?.trim(),
      ...settingRows.map(r => r.value?.trim())
    ].filter((t): t is string => Boolean(t));

    const matched = validTokens.some(t => timingSafeTokenEqual(providedToken, t));
    if (matched) {
      const primaryAdminId = await getPrimaryAdminUserId(db);
      return { userId: primaryAdminId === 'system' ? null : primaryAdminId, via: 'token' };
    }

    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않은 보안 토큰입니다. 설정 > 24시 GPS 수신 설정의 보안 토큰을 확인해주세요.'
    });
  }

  // 단일 로컬 실행 모드에서는 비로그인 상태도 허용, Vercel 클라우드에서는 인증 필수
  if (!db.isVercel) {
    return { userId: null, via: 'local' };
  }

  throw createError({
    statusCode: 401,
    statusMessage: '로그인이 필요하거나 유효한 보안 토큰(?token=...)이 필요합니다.'
  });
}

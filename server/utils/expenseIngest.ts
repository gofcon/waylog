import { getDb } from './db';
import { parseExpensePayload, type ExpensePayloadInput, type ParsedExpenseResult } from './expenseParser';

export interface IngestExpenseResult {
  inserted: boolean;
  duplicate: boolean;
  id: string;
  parsed: ParsedExpenseResult;
  matchedLocation?: {
    eventId: string;
    title: string;
    lat: number;
    lng: number;
  } | null;
}

function toEpochMs(ts: string): number {
  if (!ts) return NaN;
  const normalized = ts.includes('T') ? ts : ts.replace(' ', 'T');
  return Date.parse(normalized);
}

/**
 * 같은 날짜 내 ±45분 이내의 가장 가까운 방문(GPS) 이벤트 좌표를 찾아 결제 내역과 자동 연결
 */
function findNearestVisitLocation(
  db: ReturnType<typeof getDb>,
  dateStr: string,
  timestamp: string,
  deviceId?: string | null,
  userId?: string | null
) {
  const targetMs = toEpochMs(timestamp);
  if (!Number.isFinite(targetMs)) return null;

  const rows = db.prepare(`
    SELECT id, title, custom_title, timestamp, lat, lng, user_id, device_id, metadata_json
    FROM timeline_events
    WHERE journal_date = ?
      AND source IN ('owntracks', 'timeline')
      AND category = 'location'
      AND lat IS NOT NULL AND lng IS NOT NULL
      AND lat != 0 AND lng != 0
      AND (is_hidden IS NULL OR is_hidden = 0)
  `).all(dateStr) as {
    id: string;
    title: string;
    custom_title?: string | null;
    timestamp: string;
    lat: number;
    lng: number;
    user_id?: string | null;
    device_id?: string | null;
    metadata_json?: string | null;
  }[];

  const MAX_DIFF_MS = 45 * 60 * 1000;
  let best: { eventId: string; title: string; lat: number; lng: number; score: number } | null = null;

  for (const r of rows) {
    let meta: Record<string, any> = {};
    if (r.metadata_json) {
      try {
        meta = JSON.parse(r.metadata_json);
      } catch {
        meta = {};
      }
    }
    if (meta.activityType || meta.pathCount) continue;

    const startMs = toEpochMs(r.timestamp);
    const endMs = meta.endTime ? toEpochMs(meta.endTime) : startMs;
    if (!Number.isFinite(startMs)) continue;

    let diffMs: number;
    if (Number.isFinite(endMs) && targetMs >= startMs && targetMs <= endMs) {
      diffMs = 0; // 체류 시간 내부에서 결제 발생!
    } else {
      diffMs = Math.min(
        Math.abs(targetMs - startMs),
        Number.isFinite(endMs) ? Math.abs(targetMs - endMs) : Infinity
      );
    }

    if (diffMs > MAX_DIFF_MS) continue;

    // 동일 사용자/기기 일치 시 가산점
    const ownerBonus =
      (userId && r.user_id === userId) || (deviceId && r.device_id && r.device_id.toLowerCase() === deviceId.toLowerCase())
        ? -10 * 60 * 1000
        : 0;
    const score = diffMs + ownerBonus;

    if (!best || score < best.score) {
      best = {
        eventId: r.id,
        title: (r.custom_title || r.title || '').trim(),
        lat: r.lat,
        lng: r.lng,
        score
      };
    }
  }

  return best
    ? { eventId: best.eventId, title: best.title, lat: best.lat, lng: best.lng }
    : null;
}

export function ingestExpenseEvent(
  db: ReturnType<typeof getDb>,
  input: ExpensePayloadInput
): IngestExpenseResult {
  const parsed = parseExpensePayload(input);

  const explicitLat = typeof input.lat === 'number' && Number.isFinite(input.lat) ? input.lat : null;
  const explicitLng = typeof input.lng === 'number' && Number.isFinite(input.lng) ? input.lng : null;

  const matchedLocation =
    explicitLat !== null && explicitLng !== null
      ? null
      : findNearestVisitLocation(db, parsed.dateStr, parsed.timestamp, input.deviceId, input.userId);

  const finalLat = explicitLat ?? matchedLocation?.lat ?? null;
  const finalLng = explicitLng ?? matchedLocation?.lng ?? null;

  db.prepare('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)').run(
    parsed.dateStr,
    '',
    ''
  );

  const metadata = {
    merchant: parsed.merchant,
    payMethod: parsed.payMethod,
    isCancel: parsed.isCancel,
    appName: parsed.appName,
    rawSms: parsed.rawText,
    matchedLocation: matchedLocation
      ? { eventId: matchedLocation.eventId, title: matchedLocation.title }
      : undefined
  };

  const res = db.prepare(`
    INSERT OR IGNORE INTO timeline_events (
      id, journal_date, timestamp, source, category, title, description,
      amount, lat, lng, metadata_json, user_id, device_id
    )
    VALUES (?, ?, ?, 'card', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    parsed.dedupId,
    parsed.dateStr,
    parsed.timestamp,
    parsed.category,
    parsed.title,
    parsed.description,
    parsed.amount,
    finalLat,
    finalLng,
    JSON.stringify(metadata),
    input.userId || null,
    input.deviceId || null
  );

  const inserted = res.changes > 0;
  return {
    inserted,
    duplicate: !inserted,
    id: parsed.dedupId,
    parsed,
    matchedLocation
  };
}

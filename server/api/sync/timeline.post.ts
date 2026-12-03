import { createHash } from 'node:crypto';

function parseLatLngStr(str?: string): { lat: number; lng: number } | null {
  if (!str) return null;
  const parts = str.split(',').map(s => parseFloat(s.replace('°', '').trim()));
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return { lat: parts[0], lng: parts[1] };
  }
  return null;
}

function generateEventId(source: string, timestamp: string, title: string, lat?: number | null, lng?: number | null): string {
  const raw = `${source}:${timestamp}:${title}:${lat ?? ''}:${lng ?? ''}`;
  return createHash('md5').update(raw).digest('hex');
}

const activityMap: Record<string, string> = {
  IN_PASSENGER_VEHICLE: '차량 이동',
  MOTORCYCLING: '오토바이 이동',
  WALKING: '도보 이동',
  CYCLING: '자전거 이동',
  RUNNING: '달리기',
  IN_BUS: '차량 이동',
  IN_SUBWAY: '지하철 이동',
  IN_TRAIN: '기차 이동',
  FLYING: '비행기 이동',
  STILL: '정지'
};

const semanticTypeMap: Record<string, string> = {
  HOME: '집',
  WORK: '직장',
  UNKNOWN: '방문 장소'
};

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const rawData = body.data;
  const targetDate = body.date;

  if (!rawData) {
    throw createError({ statusCode: 400, statusMessage: 'JSON data is required' });
  }

  let jsonData: any = rawData;
  if (typeof rawData === 'string') {
    try {
      jsonData = JSON.parse(rawData);
    } catch (err: any) {
      throw createError({ statusCode: 400, statusMessage: `유효하지 않은 JSON 포맷입니다: ${err.message}` });
    }
  }

  const db = getDb();
  let importedCount = 0;
  let skippedCount = 0;

  // 카카오 API 키 확인 (.env 우선)
  const kakaoApiKey = getKakaoApiKey();

  const insertEvent = db.prepare(`
    INSERT OR IGNORE INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json)
    VALUES (?, ?, ?, 'timeline', 'location', ?, ?, null, ?, ?, ?)
  `);

  // 1. 최신 구글 온디바이스 포맷 (semanticSegments)
  if (jsonData.semanticSegments && Array.isArray(jsonData.semanticSegments)) {
    for (const seg of jsonData.semanticSegments) {
      const startTime = seg.startTime;
      if (!startTime) continue;
      const dateStr = targetDate || startTime.split('T')[0];

      db.prepare('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)').run(dateStr, '', '');

      if (seg.visit) {
        const v = seg.visit;
        const top = v.topCandidate || {};
        const locStr = top.placeLocation?.latLng;
        const coords = parseLatLngStr(locStr);
        let typeLabel = semanticTypeMap[top.semanticType] || '방문 장소';
        let desc = top.placeId ? `장소 ID: ${top.placeId}` : '';

        // 역지오코딩 시도 (OpenStreetMap or Kakao)
        if (coords) {
          try {
            const geo = await reverseGeocode(coords.lat, coords.lng, kakaoApiKey);
            if (geo && geo.title) {
              typeLabel = geo.title;
              desc = geo.address;
            }
          } catch {
            // fallback
          }
        }

        const eventId = generateEventId('timeline', startTime, typeLabel, coords?.lat, coords?.lng);

        const res = insertEvent.run(
          eventId,
          dateStr,
          startTime,
          typeLabel,
          desc,
          coords?.lat || null,
          coords?.lng || null,
          JSON.stringify({
            probability: v.probability,
            placeId: top.placeId,
            semanticType: top.semanticType,
            endTime: seg.endTime
          })
        );

        if (res.changes > 0) importedCount++;
        else skippedCount++;
      } else if (seg.activity) {
        const act = seg.activity;
        const top = act.topCandidate || {};
        const actLabel = activityMap[top.type] || top.type || '이동';
        const distKm = act.distanceMeters ? (act.distanceMeters / 1000).toFixed(1) + 'km 이동' : '';
        const startCoords = parseLatLngStr(act.start?.latLng);
        const eventId = generateEventId('timeline', startTime, actLabel, startCoords?.lat, startCoords?.lng);

        const res = insertEvent.run(
          eventId,
          dateStr,
          startTime,
          actLabel,
          distKm,
          startCoords?.lat || null,
          startCoords?.lng || null,
          JSON.stringify({
            activityType: top.type,
            distanceMeters: act.distanceMeters,
            endTime: seg.endTime,
            timelinePath: seg.timelinePath
          })
        );

        if (res.changes > 0) importedCount++;
        else skippedCount++;
      }
    }
  }

  return {
    success: true,
    importedCount,
    skippedCount,
    message: `Google Timeline 처리 완료: 신규 ${importedCount}개 추가, 중복 ${skippedCount}개 건너뜀.`
  };
});

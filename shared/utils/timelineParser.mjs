import { createHash } from 'node:crypto';

export const GOOGLE_ACTIVITY_MAP = {
  IN_PASSENGER_VEHICLE: '차량 이동',
  MOTORCYCLING: '오토바이 이동',
  WALKING: '도보 이동',
  CYCLING: '자전거 이동',
  RUNNING: '달리기',
  IN_BUS: '버스 이동',
  IN_SUBWAY: '지하철 이동',
  IN_TRAIN: '기차 이동',
  FLYING: '비행기 이동',
  STILL: '정지'
};

export const GOOGLE_SEMANTIC_TYPE_MAP = {
  HOME: '집',
  WORK: '직장',
  UNKNOWN: '방문 장소'
};

export function parseLatLngStr(str) {
  if (!str || typeof str !== 'string') return null;
  const parts = str.split(',').map(s => parseFloat(s.replace('°', '').trim()));
  if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return { lat: parts[0], lng: parts[1] };
  }
  return null;
}

export function generateTimelineEventId(source, timestamp, title, lat, lng) {
  const raw = `${source}:${timestamp}:${title}:${lat ?? ''}:${lng ?? ''}`;
  return createHash('md5').update(raw).digest('hex');
}

/**
 * Google Maps Timeline JSON(semanticSegments)을 표준 타임라인 엔트리 배열로 파싱합니다.
 */
export function parseGoogleTimelineSegments(jsonData, targetDate = '') {
  const entries = [];
  if (!jsonData || !Array.isArray(jsonData.semanticSegments)) {
    return entries;
  }

  for (const seg of jsonData.semanticSegments) {
    const startTime = seg?.startTime;
    if (!startTime || typeof startTime !== 'string') continue;

    const dateStr = targetDate || startTime.split('T')[0];

    if (seg.visit) {
      const v = seg.visit;
      const top = v.topCandidate || {};
      const coords = parseLatLngStr(top.placeLocation?.latLng);
      const title = GOOGLE_SEMANTIC_TYPE_MAP[top.semanticType] || '방문 장소';
      const description = top.placeId ? `장소 ID: ${top.placeId}` : '';

      entries.push({
        kind: 'visit',
        journalDate: dateStr,
        timestamp: startTime,
        title,
        description,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        metadata: {
          probability: v.probability,
          placeId: top.placeId,
          semanticType: top.semanticType,
          endTime: seg.endTime
        }
      });
    } else if (seg.activity) {
      const act = seg.activity;
      const top = act.topCandidate || {};
      const title = GOOGLE_ACTIVITY_MAP[top.type] || top.type || '이동';
      const description = act.distanceMeters
        ? `${(act.distanceMeters / 1000).toFixed(1)}km 이동`
        : '';
      const startCoords = parseLatLngStr(act.start?.latLng);

      entries.push({
        kind: 'activity',
        journalDate: dateStr,
        timestamp: startTime,
        title,
        description,
        lat: startCoords?.lat ?? null,
        lng: startCoords?.lng ?? null,
        metadata: {
          activityType: top.type,
          distanceMeters: act.distanceMeters,
          endTime: seg.endTime,
          timelinePath: seg.timelinePath
        }
      });
    }
  }

  return entries;
}

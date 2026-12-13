export const GOOGLE_ACTIVITY_MAP = {
  IN_PASSENGER_VEHICLE: '차량 이동',
  IN_VEHICLE: '차량 이동',
  MOTORCYCLING: '오토바이 이동',
  WALKING: '도보 이동',
  ON_FOOT: '도보 이동',
  CYCLING: '자전거 이동',
  ON_BICYCLE: '자전거 이동',
  RUNNING: '달리기',
  IN_BUS: '버스 이동',
  IN_SUBWAY: '지하철 이동',
  IN_TRAIN: '기차 이동',
  IN_TRAM: '트램 이동',
  IN_FERRY: '선박 이동',
  FLYING: '비행기 이동',
  STILL: '정지'
};

export const GOOGLE_SEMANTIC_TYPE_MAP = {
  HOME: '집',
  INFERRED_HOME: '집',
  TYPE_HOME: '집',
  WORK: '직장',
  INFERRED_WORK: '직장',
  TYPE_WORK: '직장',
  UNKNOWN: '방문 장소'
};

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * 다양한 Google Timeline 좌표 표현을 { lat, lng } 객체로 변환합니다.
 * 지원 형식:
 * - "37.5665°, 126.9780°" / "37.5665, 126.9780"
 * - "geo:37.5665,126.9780"
 * - { latLng: "..." } / { lat, lng } / { latitude, longitude }
 * - { latE7, lngE7 } / { latitudeE7, longitudeE7 }
 */
export function parseLatLngStr(input) {
  if (!input) return null;

  if (typeof input === 'string') {
    const cleaned = input.trim().replace(/^geo:/i, '').split(';')[0].trim();
    const parts = cleaned.split(',').map(s => parseFloat(s.replace(/°/g, '').trim()));
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      const lat = parts[0];
      const lng = parts[1];
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return { lat, lng };
      }
    }
    return null;
  }

  if (typeof input === 'object') {
    if (typeof input.latLng === 'string') {
      return parseLatLngStr(input.latLng);
    }
    if (typeof input.lat === 'number' && typeof input.lng === 'number' && Number.isFinite(input.lat) && Number.isFinite(input.lng)) {
      return { lat: input.lat, lng: input.lng };
    }
    if (typeof input.latitude === 'number' && typeof input.longitude === 'number' && Number.isFinite(input.latitude) && Number.isFinite(input.longitude)) {
      return { lat: input.latitude, lng: input.longitude };
    }
    const latE7 = input.latitudeE7 ?? input.latE7;
    const lngE7 = input.longitudeE7 ?? input.lngE7;
    if (typeof latE7 === 'number' && typeof lngE7 === 'number' && Number.isFinite(latE7) && Number.isFinite(lngE7)) {
      return { lat: latE7 / 1e7, lng: lngE7 / 1e7 };
    }
  }

  return null;
}

function normalizeIsoTimestamp(value, fallbackMs) {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  const ms = typeof fallbackMs === 'string' ? Number(fallbackMs) : fallbackMs;
  if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
    return new Date(ms).toISOString();
  }
  return null;
}

function resolveJournalDate(timestamp) {
  if (!timestamp || typeof timestamp !== 'string') return '';
  // 타임존 오프셋(Z 또는 ±HH:MM)이 포함된 ISO 문자열은 KST(UTC+9) 기준 일자로 변환
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(timestamp)) {
    const ms = Date.parse(timestamp);
    if (Number.isFinite(ms)) {
      return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
    }
  }
  const m = timestamp.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function normalizeActivityType(rawType) {
  if (!rawType || typeof rawType !== 'string') return '';
  return rawType.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

function parseFilterOptions(targetDateOrOptions) {
  if (!targetDateOrOptions) {
    return { targetDate: '', fromDate: '', toDate: '' };
  }
  if (typeof targetDateOrOptions === 'string') {
    return { targetDate: targetDateOrOptions.trim(), fromDate: '', toDate: '' };
  }
  return {
    targetDate: typeof targetDateOrOptions.targetDate === 'string' ? targetDateOrOptions.targetDate.trim() : '',
    fromDate: typeof targetDateOrOptions.fromDate === 'string' ? targetDateOrOptions.fromDate.trim() : '',
    toDate: typeof targetDateOrOptions.toDate === 'string' ? targetDateOrOptions.toDate.trim() : ''
  };
}

function isDateInRange(dateStr, { targetDate, fromDate, toDate }) {
  if (!dateStr) return false;
  if (targetDate && dateStr !== targetDate) return false;
  if (fromDate && dateStr < fromDate) return false;
  if (toDate && dateStr > toDate) return false;
  return true;
}

function pushSemanticSegment(seg, entries, filter) {
  const startTime = normalizeIsoTimestamp(seg?.startTime, seg?.startTimeMs);
  if (!startTime) return;

  const endTime = normalizeIsoTimestamp(seg?.endTime, seg?.endTimeMs);
  const dateStr = filter.targetDate || resolveJournalDate(startTime);
  if (!isDateInRange(dateStr, filter)) return;

  if (seg.visit) {
    const v = seg.visit;
    const top = v.topCandidate || {};
    const coords = parseLatLngStr(top.placeLocation) || parseLatLngStr(v.placeLocation);
    const semanticKey = typeof top.semanticType === 'string' ? top.semanticType.trim().toUpperCase() : '';
    const title = (typeof top.name === 'string' && top.name.trim())
      || GOOGLE_SEMANTIC_TYPE_MAP[semanticKey]
      || '방문 장소';
    const description = (typeof top.address === 'string' && top.address.trim())
      || (top.placeId ? `장소 ID: ${top.placeId}` : '');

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
        endTime: endTime || undefined
      }
    });
  } else if (seg.activity) {
    const act = seg.activity;
    const top = act.topCandidate || {};
    const normType = normalizeActivityType(top.type || act.activityType);
    const title = GOOGLE_ACTIVITY_MAP[normType] || top.type || '이동';
    const dist = typeof act.distanceMeters === 'number' ? act.distanceMeters : Number(act.distanceMeters);
    const description = Number.isFinite(dist) && dist > 0
      ? `${(dist / 1000).toFixed(1)}km 이동`
      : '';
    const startCoords = parseLatLngStr(act.start) || parseLatLngStr(act.startLocation);

    entries.push({
      kind: 'activity',
      journalDate: dateStr,
      timestamp: startTime,
      title,
      description,
      lat: startCoords?.lat ?? null,
      lng: startCoords?.lng ?? null,
      metadata: {
        activityType: normType || top.type || undefined,
        distanceMeters: Number.isFinite(dist) ? dist : undefined,
        endTime: endTime || undefined
      }
    });
  }
}

function pushLegacyTimelineObject(obj, entries, filter) {
  if (!obj || typeof obj !== 'object') return;

  if (obj.placeVisit) {
    const pv = obj.placeVisit;
    const startTime = normalizeIsoTimestamp(pv.duration?.startTimestamp, pv.duration?.startTimestampMs);
    if (!startTime) return;
    const endTime = normalizeIsoTimestamp(pv.duration?.endTimestamp, pv.duration?.endTimestampMs);
    const dateStr = filter.targetDate || resolveJournalDate(startTime);
    if (!isDateInRange(dateStr, filter)) return;

    const loc = pv.location || {};
    const coords = parseLatLngStr(loc) || parseLatLngStr(pv.centerLatE7 != null ? { latE7: pv.centerLatE7, lngE7: pv.centerLngE7 } : null);
    const semanticKey = typeof loc.semanticType === 'string' ? loc.semanticType.trim().toUpperCase() : '';
    const title = (typeof loc.name === 'string' && loc.name.trim())
      || GOOGLE_SEMANTIC_TYPE_MAP[semanticKey]
      || '방문 장소';
    const description = (typeof loc.address === 'string' && loc.address.trim())
      || (loc.placeId ? `장소 ID: ${loc.placeId}` : '');

    entries.push({
      kind: 'visit',
      journalDate: dateStr,
      timestamp: startTime,
      title,
      description,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      metadata: {
        probability: pv.locationConfidence,
        placeId: loc.placeId,
        semanticType: loc.semanticType,
        endTime: endTime || undefined
      }
    });
  } else if (obj.activitySegment) {
    const act = obj.activitySegment;
    const startTime = normalizeIsoTimestamp(act.duration?.startTimestamp, act.duration?.startTimestampMs);
    if (!startTime) return;
    const endTime = normalizeIsoTimestamp(act.duration?.endTimestamp, act.duration?.endTimestampMs);
    const dateStr = filter.targetDate || resolveJournalDate(startTime);
    if (!isDateInRange(dateStr, filter)) return;

    const rawType = act.activityType || act.activities?.[0]?.activityType || '';
    const normType = normalizeActivityType(rawType);
    const title = GOOGLE_ACTIVITY_MAP[normType] || rawType || '이동';
    const dist = typeof act.distance === 'number' ? act.distance : Number(act.distance);
    const description = Number.isFinite(dist) && dist > 0
      ? `${(dist / 1000).toFixed(1)}km 이동`
      : '';
    const startCoords = parseLatLngStr(act.startLocation);

    entries.push({
      kind: 'activity',
      journalDate: dateStr,
      timestamp: startTime,
      title,
      description,
      lat: startCoords?.lat ?? null,
      lng: startCoords?.lng ?? null,
      metadata: {
        activityType: normType || rawType || undefined,
        distanceMeters: Number.isFinite(dist) ? dist : undefined,
        endTime: endTime || undefined
      }
    });
  }
}

function parseRawRecordsLocations(locations, entries, filter) {
  // Records.json(raw E7 points)은 수십만 건에 이를 수 있으므로 최소 15분 간격으로 대표 포인트 샘플링
  const MIN_GAP_MS = 15 * 60 * 1000;
  let lastKeptMs = -Infinity;

  for (const pt of locations) {
    const timestamp = normalizeIsoTimestamp(pt?.timestamp, pt?.timestampMs);
    if (!timestamp) continue;

    const dateStr = filter.targetDate || resolveJournalDate(timestamp);
    if (!isDateInRange(dateStr, filter)) continue;

    const ms = Date.parse(timestamp);
    if (Number.isFinite(ms) && ms - lastKeptMs < MIN_GAP_MS) continue;

    const coords = parseLatLngStr(pt);
    if (!coords) continue;

    if (Number.isFinite(ms)) lastKeptMs = ms;

    entries.push({
      kind: 'visit',
      journalDate: dateStr,
      timestamp,
      title: '위치 기록',
      description: '',
      lat: coords.lat,
      lng: coords.lng,
      metadata: {
        sourceFormat: 'records_e7',
        accuracy: pt.accuracy
      }
    });
  }
}

/**
 * Google Maps Timeline JSON(온디바이스 semanticSegments, Takeout timelineObjects E7, Records.json E7)을
 * 표준 타임라인 엔트리 배열로 파싱합니다. (브라우저·서버 공용, Node 의존성 없음)
 */
export function parseGoogleTimelineSegments(jsonData, targetDateOrOptions = '') {
  const entries = [];
  if (!jsonData || typeof jsonData !== 'object') {
    return entries;
  }

  const filter = parseFilterOptions(targetDateOrOptions);

  // 1. 온디바이스 semanticSegments (또는 최상위 배열이 세그먼트 목록인 경우)
  if (Array.isArray(jsonData.semanticSegments)) {
    for (const seg of jsonData.semanticSegments) {
      pushSemanticSegment(seg, entries, filter);
    }
  } else if (Array.isArray(jsonData)) {
    for (const seg of jsonData) {
      if (seg?.visit || seg?.activity) {
        pushSemanticSegment(seg, entries, filter);
      } else if (seg?.placeVisit || seg?.activitySegment) {
        pushLegacyTimelineObject(seg, entries, filter);
      }
    }
  }

  // 2. 구형 Takeout Semantic Location History (timelineObjects)
  if (Array.isArray(jsonData.timelineObjects)) {
    for (const obj of jsonData.timelineObjects) {
      pushLegacyTimelineObject(obj, entries, filter);
    }
  }

  // 3. 구형 Takeout Records.json (locations E7) — 위 형식이 없을 때만 폴백
  if (entries.length === 0 && Array.isArray(jsonData.locations)) {
    parseRawRecordsLocations(jsonData.locations, entries, filter);
  }

  return entries;
}

/**
 * 파싱된 엔트리 배열의 날짜 범위 및 건수 요약을 산출합니다.
 */
export function summarizeTimelineEntries(entries) {
  let minDate = '';
  let maxDate = '';
  let visitCount = 0;
  let activityCount = 0;

  for (const e of entries) {
    if (e.kind === 'visit') visitCount++;
    else activityCount++;
    if (e.journalDate) {
      if (!minDate || e.journalDate < minDate) minDate = e.journalDate;
      if (!maxDate || e.journalDate > maxDate) maxDate = e.journalDate;
    }
  }

  return {
    totalCount: entries.length,
    visitCount,
    activityCount,
    minDate,
    maxDate
  };
}

export const DEFAULT_LOCATION_RADIUS_METERS = 30;
export const MIN_LOCATION_RADIUS_METERS = 10;
export const MAX_LOCATION_RADIUS_METERS = 1000;

export interface SavedLocationCandidate {
  id?: number;
  coord_key: string;
  lat: number;
  lng: number;
  title: string;
  address: string;
  source: string;
  radius?: number | null;
}

export interface MatchedSavedLocation extends SavedLocationCandidate {
  radius: number;
  distanceMeters: number;
}

export function formatCoordKey(lat: number, lng: number, precision = 5): string {
  return `${lat.toFixed(precision)},${lng.toFixed(precision)}`;
}

export function normalizeLocationRadius(
  value: unknown,
  fallback = DEFAULT_LOCATION_RADIUS_METERS
): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_LOCATION_RADIUS_METERS, Math.min(MAX_LOCATION_RADIUS_METERS, Math.round(num)));
}

export function isUpgradableLocationSource(source?: string | null): boolean {
  return !source || source === 'osm' || source === 'fallback';
}

export function getLocationSourcePriority(source?: string | null): number {
  switch (source) {
    case 'custom':
      return 3;
    case 'naver':
    case 'google':
    case 'csv':
    case 'import':
      return 2;
    case 'kakao':
      return 1;
    default:
      return 0;
  }
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * 저장된 위치(location_cache) 후보들 중 주어진 GPS 좌표와 일치하는 최적 항목 선택
 * - 저장된 radius(기본 30m, 10~1000m) 반경 이내인 항목만 대상
 * - Kakao API 키가 설정되어 있으면 저품질 소스(osm/fallback)는 업그레이드 대상이므로 스킵
 * - 우선순위: 사용자 커스텀(custom) > 외부 임포트(naver/google 등) > 카카오 > OSM, 동순위 시 가장 가까운 거리 우선
 */
export function selectBestSavedLocation(
  candidates: SavedLocationCandidate[],
  lat: number,
  lng: number,
  hasKakaoKey: boolean
): MatchedSavedLocation | null {
  if (!candidates || candidates.length === 0) return null;

  const matched: MatchedSavedLocation[] = [];

  for (const row of candidates) {
    if (!row.title || !row.title.trim()) continue;
    if (hasKakaoKey && isUpgradableLocationSource(row.source)) continue;

    const effectiveRadius = normalizeLocationRadius(row.radius, DEFAULT_LOCATION_RADIUS_METERS);
    const distanceMeters = calculateDistanceMeters(lat, lng, row.lat, row.lng);

    if (distanceMeters <= effectiveRadius) {
      matched.push({
        ...row,
        radius: effectiveRadius,
        distanceMeters
      });
    }
  }

  if (matched.length === 0) return null;

  matched.sort((a, b) => {
    const prioDiff = getLocationSourcePriority(b.source) - getLocationSourcePriority(a.source);
    if (prioDiff !== 0) return prioDiff;
    return a.distanceMeters - b.distanceMeters;
  });

  return matched[0] || null;
}

function normalizeTitleForDedup(title?: string | null): string {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

/**
 * 반경(radius) 기반 중복 위치 판별 헬퍼
 * - autoGeocode 모드: 자동 수집 소스(kakao/osm/fallback) 중 반경 이내 가장 가까운 기존 항목 반환 (업데이트/중복방지용)
 * - namedPlace 모드: 동일 명칭이 반경 이내에 이미 존재하면 중복으로 판별 (서로 다른 상호명은 같은 건물/인접 위치여도 별도 저장 허용)
 */
export function findRadiusDuplicate(
  candidates: SavedLocationCandidate[],
  lat: number,
  lng: number,
  options?: {
    mode?: 'autoGeocode' | 'namedPlace';
    title?: string;
    radiusMeters?: number;
  }
): MatchedSavedLocation | null {
  if (!candidates || candidates.length === 0) return null;

  const mode = options?.mode || 'autoGeocode';
  const targetNormTitle = normalizeTitleForDedup(options?.title);
  const incomingRadius = normalizeLocationRadius(options?.radiusMeters, DEFAULT_LOCATION_RADIUS_METERS);

  let best: MatchedSavedLocation | null = null;

  for (const row of candidates) {
    if (mode === 'autoGeocode') {
      // 사용자 커스텀/외부 임포트 장소는 자동 지오코딩이 절대 덮어쓰지 않음
      if (getLocationSourcePriority(row.source) >= 2) continue;
    }

    const rowRadius = normalizeLocationRadius(row.radius, DEFAULT_LOCATION_RADIUS_METERS);
    const effectiveRadius = Math.max(rowRadius, incomingRadius);
    const distanceMeters = calculateDistanceMeters(lat, lng, row.lat, row.lng);
    if (distanceMeters > effectiveRadius) continue;

    if (mode === 'namedPlace') {
      const rowNormTitle = normalizeTitleForDedup(row.title);
      if (!targetNormTitle || rowNormTitle !== targetNormTitle) {
        continue;
      }
    }

    if (!best || distanceMeters < best.distanceMeters) {
      best = {
        ...row,
        radius: rowRadius,
        distanceMeters
      };
    }
  }

  return best;
}

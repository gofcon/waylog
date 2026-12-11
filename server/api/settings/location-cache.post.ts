import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  findRadiusDuplicate,
  formatCoordKey,
  normalizeLocationRadius,
  type SavedLocationCandidate
} from '../../utils/locationMatcher';

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {};
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
  const address = typeof body.address === 'string' ? body.address.trim().slice(0, 500) : '';
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const radius = normalizeLocationRadius(body.radius, DEFAULT_LOCATION_RADIUS_METERS);
  const force = Boolean(body.force);

  if (!title) {
    throw createError({
      statusCode: 400,
      statusMessage: '장소 표시명(title)을 입력해주세요.'
    });
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 위도(lat: -90~90)와 경도(lng: -180~180)를 입력해주세요.'
    });
  }

  const db = await getDb();

  // 반경 내 동일 명칭 중복 확인 (서로 다른 상호명은 같은 좌표·같은 건물이라도 등록 허용)
  if (!force) {
    const latDelta = 0.012;
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const lngDelta = latDelta / cosLat;

    const nearby = await db.all<SavedLocationCandidate>(
      `
      SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius
      FROM location_cache
      WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, lat - latDelta, lat + latDelta, lng - lngDelta, lng + lngDelta]
    );

    const dup = findRadiusDuplicate(nearby, lat, lng, {
      mode: 'namedPlace',
      title,
      radiusMeters: radius
    });

    if (dup) {
      throw createError({
        statusCode: 409,
        statusMessage: `반경 내에 동일한 이름의 저장된 위치(#${dup.id} "${dup.title}", 약 ${Math.round(dup.distanceMeters)}m 거리)가 이미 있습니다.`
      });
    }
  }

  const coordKey = formatCoordKey(lat, lng, 5);
  const res = await db.run(
    `
    INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'custom', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `,
    [coordKey, lat, lng, title, address, radius]
  );

  clearMemoryCache();

  const newId = res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : 0;
  const created = newId
    ? await db.get<any>(
        `SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, created_at, updated_at
         FROM location_cache WHERE id = ?`,
        [DEFAULT_LOCATION_RADIUS_METERS, newId]
      )
    : null;

  return {
    success: true,
    message: `저장된 위치 #${newId} "${title}" (반경 ${radius}m)가 커스텀으로 등록되었습니다.`,
    item: created || {
      id: newId,
      coord_key: coordKey,
      lat,
      lng,
      title,
      address,
      source: 'custom',
      radius
    }
  };
});

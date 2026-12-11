import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  findRadiusDuplicate,
  formatCoordKey,
  normalizeLocationRadius,
  type SavedLocationCandidate
} from '../../utils/locationMatcher';
import { resolveLocationActor } from '../../utils/security';

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {};
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
  const address = typeof body.address === 'string' ? body.address.trim().slice(0, 500) : '';
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const radius = normalizeLocationRadius(body.radius, DEFAULT_LOCATION_RADIUS_METERS);
  const requestedScope = body.scope === 'system' ? 'system' : 'personal';

  const actor = await resolveLocationActor(event);

  if (requestedScope === 'system' && !actor.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: '시스템 공용 위치는 관리자만 등록할 수 있습니다.'
    });
  }

  const targetUserId = requestedScope === 'system' ? null : (actor.userId || null);
  const effectiveScope = targetUserId ? 'personal' : 'system';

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

  // 동일 범위(내 커스텀 또는 시스템 공용) 내 완전 중복만 차단
  // (시스템 공용과 같은 좌표·명칭이라도 개인 오버라이드는 등록 허용)
  const latDelta = 0.012;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const lngDelta = latDelta / cosLat;

  const scopeSql = targetUserId ? 'AND user_id = ?' : 'AND user_id IS NULL';
  const queryArgs: any[] = [
    DEFAULT_LOCATION_RADIUS_METERS,
    lat - latDelta,
    lat + latDelta,
    lng - lngDelta,
    lng + lngDelta
  ];
  if (targetUserId) {
    queryArgs.push(targetUserId);
  }

  const nearby = await db.all<SavedLocationCandidate>(
    `
    SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, user_id
    FROM location_cache
    WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?
      ${scopeSql}
  `,
    queryArgs
  );

  const dup = findRadiusDuplicate(nearby, lat, lng, {
    mode: 'namedPlace',
    title,
    address,
    radiusMeters: radius
  });

  if (dup) {
    throw createError({
      statusCode: 409,
      statusMessage: `완전히 중복되는 저장된 위치(#${dup.id} "${dup.title}", 약 ${Math.round(dup.distanceMeters)}m 거리)가 이미 등록되어 있습니다.`
    });
  }

  const coordKey = formatCoordKey(lat, lng, 5);
  const res = await db.run(
    `
    INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, user_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'custom', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `,
    [coordKey, lat, lng, title, address, radius, targetUserId]
  );

  clearMemoryCache();

  const newId = res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : 0;
  const created = newId
    ? await db.get<any>(
        `SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, user_id, created_at, updated_at
         FROM location_cache WHERE id = ?`,
        [DEFAULT_LOCATION_RADIUS_METERS, newId]
      )
    : null;

  const scopeLabel = effectiveScope === 'personal' ? '내 커스텀' : '시스템 공용';
  return {
    success: true,
    message: `[${scopeLabel}] 저장된 위치 #${newId} "${title}" (반경 ${radius}m)가 등록되었습니다.`,
    item: created
      ? { ...created, scope: effectiveScope }
      : {
          id: newId,
          coord_key: coordKey,
          lat,
          lng,
          title,
          address,
          source: 'custom',
          radius,
          user_id: targetUserId,
          scope: effectiveScope
        }
  };
});

import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  findRadiusDuplicate,
  formatCoordKey,
  normalizeLocationRadius,
  type SavedLocationCandidate
} from '../../utils/locationMatcher';
import { resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security';

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {};
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
  const address = typeof body.address === 'string' ? body.address.trim().slice(0, 500) : '';
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const radius = normalizeLocationRadius(body.radius, DEFAULT_LOCATION_RADIUS_METERS);

  const actor = await resolveLocationActor(event);
  // user.admin_yn = 'Y'이면 시스템 공용(관리자 ID 소유), 'N'이면 해당 사용자 개인 커스텀(일반 사용자 ID 소유)
  // location_cache.user_id는 항상 실제 사용자 ID(NULL 금지)로 저장
  const targetUserId = actor.userId;
  const effectiveScope = actor.isAdmin ? 'system' : 'personal';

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

  // 동일 범위(관리자 시스템 공용 또는 본인 개인 커스텀) 내 완전 중복만 차단
  // (시스템 공용과 같은 좌표·명칭이라도 일반 사용자의 개인 오버라이드는 등록 허용)
  const latDelta = 0.012;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const lngDelta = latDelta / cosLat;

  const scopeSql = actor.isAdmin ? `AND ${SYSTEM_LOCATION_SQL_EXPR}` : 'AND lc.user_id = ?';
  const queryArgs: any[] = [
    DEFAULT_LOCATION_RADIUS_METERS,
    lat - latDelta,
    lat + latDelta,
    lng - lngDelta,
    lng + lngDelta
  ];
  if (!actor.isAdmin) {
    queryArgs.push(targetUserId);
  }

  const nearby = await db.all<SavedLocationCandidate>(
    `
    SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
           COALESCE(lc.radius, ?) as radius, lc.user_id,
           UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn
    FROM location_cache lc
    LEFT JOIN user u ON lc.user_id = u.id
    WHERE lc.lat BETWEEN ? AND ? AND lc.lng BETWEEN ? AND ?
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
      ? { ...created, owner_admin_yn: actor.adminYn, scope: effectiveScope }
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
          owner_admin_yn: actor.adminYn,
          scope: effectiveScope
        }
  };
});

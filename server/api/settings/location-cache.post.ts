import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  findRadiusDuplicate,
  formatCoordKey,
  normalizeLocationRadius,
  type SavedLocationCandidate
} from '../../utils/locationMatcher'
import { getPrimaryAdminUserId, resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : ''
  const address = typeof body.address === 'string' ? body.address.trim().slice(0, 500) : ''
  const lat = Number(body.lat)
  const lng = Number(body.lng)
  const radius = normalizeLocationRadius(body.radius, DEFAULT_LOCATION_RADIUS_METERS)

  await resolveLocationActor(event)
  // 장소 등록은 누구나 가능하며 항상 시스템 공용 장소(대표 관리자 소유)로 저장
  // (개인 표시명 변경은 location-cache.put 에서 개인 커스텀 행으로 별도 관리)
  const db = await getDb()
  const targetUserId = await getPrimaryAdminUserId(db)
  const effectiveScope = 'system' as const

  if (!title) {
    throw createError({
      statusCode: 400,
      statusMessage: '장소 표시명(title)을 입력해주세요.'
    })
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 위도(lat: -90~90)와 경도(lng: -180~180)를 입력해주세요.'
    })
  }

  // 시스템 공용 장소 내 완전 중복만 차단
  const latDelta = 0.012
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180))
  const lngDelta = latDelta / cosLat

  const scopeSql = `AND ${SYSTEM_LOCATION_SQL_EXPR}`
  const queryArgs: SqlArg[] = [
    DEFAULT_LOCATION_RADIUS_METERS,
    lat - latDelta,
    lat + latDelta,
    lng - lngDelta,
    lng + lngDelta
  ]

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
  )

  const dup = findRadiusDuplicate(nearby, lat, lng, {
    mode: 'namedPlace',
    title,
    address,
    radiusMeters: radius
  })

  if (dup) {
    throw createError({
      statusCode: 409,
      statusMessage: `완전히 중복되는 저장된 위치(#${dup.id} "${dup.title}", 약 ${Math.round(dup.distanceMeters)}m 거리)가 이미 등록되어 있습니다.`
    })
  }

  const coordKey = formatCoordKey(lat, lng, 5)
  const res = await db.run(
    `
    INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, user_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'custom', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `,
    [coordKey, lat, lng, title, address, radius, targetUserId]
  )

  clearMemoryCache()

  const newId = res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : 0
  const created = newId
    ? await db.get<Record<string, unknown>>(
        `SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, user_id, created_at, updated_at
         FROM location_cache WHERE id = ?`,
        [DEFAULT_LOCATION_RADIUS_METERS, newId]
      )
    : null

  const scopeLabel = '시스템 공용'
  return {
    success: true,
    message: `[${scopeLabel}] 저장된 위치 #${newId} "${title}" (반경 ${radius}m)가 등록되었습니다.`,
    item: created
      ? { ...created, owner_admin_yn: 'Y', scope: effectiveScope }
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
          owner_admin_yn: 'Y',
          scope: effectiveScope
        }
  }
})

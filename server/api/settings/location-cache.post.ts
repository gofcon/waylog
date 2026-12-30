import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { DEFAULT_LOCATION_RADIUS_METERS, findRadiusDuplicate, formatCoordKey, normalizeLocationRadius } from '../../utils/locationMatcher'
import { boxAround, findPlaceById, insertPlaceStatement, loadPlacesForDuplicateCheck, resolvePlaceOwnerId } from '../../utils/placeStore'
import { writePlaceFileInBackground } from '../../utils/placeFileSync'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { createPlaceSchema } from '#shared/schemas/settings'

/** 장소 등록: 일반 계정은 내 장소, 관리자는 시스템 공용 장소 */
export default defineEventHandler(async (event) => {
  const { title, address, lat, lng, radius: rawRadius } = await readBodyWith(event, createPlaceSchema)
  const radius = normalizeLocationRadius(rawRadius, DEFAULT_LOCATION_RADIUS_METERS)

  const actor = await resolveLocationActor(event)
  const db = await getDb()

  const dup = findRadiusDuplicate(await loadPlacesForDuplicateCheck(db, actor.userId, boxAround(lat, lng)), lat, lng, {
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

  const insert = insertPlaceStatement({
    userId: await resolvePlaceOwnerId(db, actor),
    coordKey: formatCoordKey(lat, lng, 5),
    lat,
    lng,
    title,
    address,
    source: 'custom',
    radius
  })
  const res = await db.run(insert.sql, insert.args)
  clearMemoryCache()
  await writePlaceFileInBackground(db, actor)

  const newId = Number(res.lastInsertRowid ?? 0)
  const created = await findPlaceById(db, newId)
  return {
    success: true,
    message: `[${actor.isAdmin ? '시스템 공용' : '내 장소'}] 저장된 위치 #${newId} "${title}" (반경 ${radius}m)가 등록되었습니다.`,
    item: created && { ...created, scope: actor.isAdmin ? 'system' as const : 'personal' as const }
  }
})

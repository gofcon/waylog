import type { MapPlaceGroup } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { calculateDistanceMeters } from '../../utils/locationMatcher'
import { resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security'

interface PlaceRow {
  title: string
  lat: number
  lng: number
}

/**
 * 지도에 겹쳐 볼 장소 묶음 (시스템 장소). 여러 묶음에 든 장소는 묶음마다 줌
 * - 경로는 받지 않음. 경로 주위의 장소는 브라우저가 고름
 * - 사용자가 자기만의 이름으로 고친 장소는 그 이름으로 줌
 */
export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event)
  const db = await getDb()
  const [rows, personalRows] = await Promise.all([
    db.all<PlaceRow & { group_name: string }>(
      `SELECT g.group_name, lc.title, lc.lat, lc.lng
       FROM location_cache_groups g
       JOIN location_cache lc ON lc.id = g.location_id
       LEFT JOIN user u ON lc.user_id = u.id
       WHERE ${SYSTEM_LOCATION_SQL_EXPR}
       ORDER BY g.group_name, lc.id`
    ),
    actor.isAdmin
      ? []
      : db.all<PlaceRow>('SELECT title, lat, lng FROM location_cache WHERE user_id = ? AND source = \'custom\'', [actor.userId])
  ])

  const groups = new Map<string, MapPlaceGroup>()
  for (const row of rows) {
    const lat = Number(row.lat)
    const lng = Number(row.lng)
    const renamed = personalRows.find(p => calculateDistanceMeters(lat, lng, Number(p.lat), Number(p.lng)) <= 5)
    if (!groups.has(row.group_name)) groups.set(row.group_name, { name: row.group_name, places: [] })
    groups.get(row.group_name)!.places.push([renamed?.title || row.title, lat, lng])
  }

  setHeader(event, 'Cache-Control', 'private, no-store')
  return { groups: [...groups.values()] }
})

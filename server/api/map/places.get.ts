import type { MapPlaceGroup } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { loadVisibleGroups } from '../../utils/placeStore'
import { resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security'

interface GroupItemRow {
  group_id: number
  uid: string | null
  title: string
  lat: number
  lng: number
}

/**
 * 지도에 겹쳐 볼 장소 그룹 (시스템 그룹 + 내 그룹). 여러 그룹에 든 장소는 그룹마다 줌
 * - 경로는 받지 않음. 경로 주위의 장소는 브라우저가 고름
 * - 사용자가 자기만의 이름으로 고친 장소는 그 이름과 좌표로 줌
 * - 이름이 같은 시스템 그룹과 내 그룹은 하나로 보여 줌
 */
export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event)
  const db = await getDb()
  const visibleGroups = await loadVisibleGroups(db, actor.userId)
  const groupIds = visibleGroups.map(g => Number(g.id))

  const [rows, overrides] = await Promise.all([
    groupIds.length === 0
      ? []
      : db.all<GroupItemRow>(
          `SELECT i.group_id, lc.uid, lc.title, lc.lat, lc.lng
           FROM place_group_items i
           JOIN location_cache lc ON lc.id = i.location_id
           LEFT JOIN user u ON lc.user_id = u.id
           WHERE i.group_id IN (${groupIds.join(', ')}) AND lc.deleted_at IS NULL
             AND (${SYSTEM_LOCATION_SQL_EXPR} OR lc.user_id = ? OR lc.organization_id = ?)
           ORDER BY lc.id`,
          [actor.userId, actor.activeOrgId ?? '']
        ),
    db.all<{ base_uid: string, title: string, lat: number, lng: number }>(
      'SELECT base_uid, title, lat, lng FROM location_cache WHERE user_id = ? AND base_uid IS NOT NULL AND deleted_at IS NULL',
      [actor.userId]
    )
  ])

  const overrideByUid = new Map(overrides.map(o => [o.base_uid, o]))
  const nameById = new Map(visibleGroups.map(g => [Number(g.id), g.name]))
  const groups = new Map<string, { group: MapPlaceGroup, seen: Set<string> }>()
  for (const row of rows) {
    const name = nameById.get(Number(row.group_id))
    if (!name) continue
    if (!groups.has(name)) groups.set(name, { group: { name, places: [] }, seen: new Set() })
    const { group, seen } = groups.get(name)!
    const place = (row.uid && overrideByUid.get(row.uid)) || row
    const lat = Number(place.lat)
    const lng = Number(place.lng)
    const key = `${place.title}|${lat}|${lng}`
    if (seen.has(key)) continue
    seen.add(key)
    group.places.push([place.title, lat, lng])
  }

  setHeader(event, 'Cache-Control', 'private, no-store')
  return { groups: [...groups.values()].map(({ group }) => group).sort((a, b) => a.name.localeCompare(b.name, 'ko')) }
})

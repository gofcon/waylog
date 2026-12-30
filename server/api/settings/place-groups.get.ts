import type { PlaceGroupSummary } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { canEditGroup, loadVisibleGroups } from '../../utils/placeStore'
import { resolveLocationActor } from '../../utils/security'

/** 장소 묶음 목록: 시스템 묶음 + 내 묶음 (이름 · 장소 수) */
export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event)
  const db = await getDb()
  const [groups, counts] = await Promise.all([
    loadVisibleGroups(db, actor.userId),
    db.all<{ group_id: number, count: number }>(
      `SELECT i.group_id, COUNT(*) as count
       FROM place_group_items i
       JOIN location_cache lc ON lc.id = i.location_id
       WHERE lc.deleted_at IS NULL
       GROUP BY i.group_id`
    )
  ])
  const countById = new Map(counts.map(c => [Number(c.group_id), Number(c.count)]))
  return {
    groups: groups.map((g): PlaceGroupSummary => ({
      uid: g.uid,
      name: g.name,
      count: countById.get(Number(g.id)) ?? 0,
      scope: g.is_system ? 'system' : 'personal',
      editable: canEditGroup(g, actor)
    }))
  }
})

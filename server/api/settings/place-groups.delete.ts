import { deletePlaceGroupSchema } from '#shared/schemas/settings'
import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { deletePlaceStatements, requireEditableGroup, type PlaceRow } from '../../utils/placeStore'
import { writePlaceFileInBackground } from '../../utils/placeFileSync'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'

/**
 * 장소 그룹 삭제: 내 그룹, 관리자면 시스템 그룹
 * - 이 그룹으로 새로 들어온 장소는 지우고, 원래 있던 장소와 다른 그룹에도 든 장소는 남김
 * - 같은 주인의 장소와 그룹만 봄. 내 그룹을 지워도 시스템 장소는 그대로임
 */
export default defineEventHandler(async (event) => {
  const { uid } = await readBodyWith(event, deletePlaceGroupSchema)
  const actor = await resolveLocationActor(event)
  const db = await getDb()
  const group = await requireEditableGroup(db, actor, uid)

  const originSql = 'SELECT location_id FROM place_group_items WHERE group_id = ? AND is_origin = 1'
  const otherGroupsSql = 'SELECT id FROM place_groups WHERE user_id = ? AND id != ? AND deleted_at IS NULL'
  const places = await db.all<PlaceRow>(
    `SELECT id, uid, base_uid, user_id FROM location_cache
     WHERE id IN (${originSql}) AND user_id = ? AND deleted_at IS NULL
       AND id NOT IN (SELECT location_id FROM place_group_items WHERE group_id IN (${otherGroupsSql}))`,
    [group.id, group.user_id, group.user_id, group.id]
  )

  // 다른 그룹에 남는 장소는 그 그룹을 지울 때 지워지도록 넘김
  await db.run(
    `UPDATE place_group_items SET is_origin = 1 WHERE group_id IN (${otherGroupsSql}) AND location_id IN (${originSql})`,
    [group.user_id, group.id, group.id]
  )
  const statements = await deletePlaceStatements(db, places)
  for (let i = 0; i < statements.length; i += 200) await db.batch(statements.slice(i, i + 200))
  await db.batch([
    { sql: 'DELETE FROM place_group_items WHERE group_id = ?', args: [group.id] },
    { sql: 'UPDATE place_groups SET deleted_at = ?, edited_at = MAX(?, edited_at + 1) WHERE id = ?', args: [Date.now(), Date.now(), group.id] }
  ])
  clearMemoryCache()
  await writePlaceFileInBackground(db, actor)
  return { success: true, deletedCount: places.length }
})

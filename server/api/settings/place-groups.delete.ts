import { deletePlaceGroupSchema } from '#shared/schemas/settings'
import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'

/**
 * 장소 묶음 삭제 (관리자만)
 * - 이 묶음으로 새로 들어온 장소는 지우고, 원래 있던 장소와 다른 묶음에도 든 장소는 남김
 */
export default defineEventHandler(async (event) => {
  const { name } = await readBodyWith(event, deletePlaceGroupSchema)
  const actor = await resolveLocationActor(event)
  if (!actor.isAdmin) {
    throw createError({ statusCode: 403, statusMessage: '장소 묶음은 관리자만 삭제할 수 있습니다.' })
  }

  const db = await getDb()
  const originSql = 'SELECT location_id FROM location_cache_groups WHERE group_name = ? AND is_origin = 1'
  const countPlaces = async () => Number((await db.get<{ count: number }>('SELECT COUNT(*) as count FROM location_cache'))?.count ?? 0)
  const before = await countPlaces()
  await db.batch([
    // 다른 묶음에 남는 장소는 그 묶음을 지울 때 지워지도록 넘김
    { sql: `UPDATE location_cache_groups SET is_origin = 1 WHERE group_name != ? AND location_id IN (${originSql})`, args: [name, name] },
    {
      sql: `DELETE FROM location_cache
            WHERE id IN (${originSql})
              AND id NOT IN (SELECT location_id FROM location_cache_groups WHERE group_name != ?)
              AND (user_id IN (SELECT id FROM user WHERE UPPER(COALESCE(admin_yn, 'N')) = 'Y') OR user_id = 'system' OR user_id IS NULL OR TRIM(user_id) = '')`,
      args: [name, name]
    },
    { sql: 'DELETE FROM location_cache_groups WHERE group_name = ?', args: [name] }
  ])
  clearMemoryCache()
  return { success: true, deletedCount: Math.max(0, before - await countPlaces()) }
})

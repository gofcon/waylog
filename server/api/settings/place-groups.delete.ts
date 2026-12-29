import { deletePlaceGroupSchema } from '#shared/schemas/settings'
import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'

/** 묶음에 든 시스템 장소를 모두 삭제 (관리자만) */
export default defineEventHandler(async (event) => {
  const { name } = await readBodyWith(event, deletePlaceGroupSchema)
  const actor = await resolveLocationActor(event)
  if (!actor.isAdmin) {
    throw createError({ statusCode: 403, statusMessage: '장소 묶음은 관리자만 삭제할 수 있습니다.' })
  }

  const db = await getDb()
  const res = await db.run(
    `DELETE FROM location_cache
     WHERE group_name = ?
       AND (user_id IN (SELECT id FROM user WHERE UPPER(COALESCE(admin_yn, 'N')) = 'Y') OR user_id = 'system' OR user_id IS NULL OR TRIM(user_id) = '')`,
    [name]
  )
  clearMemoryCache()
  return { success: true, deletedCount: res.changes }
})

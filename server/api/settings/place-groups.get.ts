import type { PlaceGroupSummary } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security'

/** 시스템 장소 묶음 목록 (이름 · 장소 수) */
export default defineEventHandler(async (event) => {
  const { isAdmin } = await resolveLocationActor(event)
  const db = await getDb()
  const groups = await db.all<PlaceGroupSummary>(
    `SELECT lc.group_name as name, COUNT(*) as count
     FROM location_cache lc
     LEFT JOIN user u ON lc.user_id = u.id
     WHERE lc.group_name IS NOT NULL AND lc.group_name != '' AND ${SYSTEM_LOCATION_SQL_EXPR}
     GROUP BY lc.group_name
     ORDER BY lc.group_name`
  )
  return { groups, isAdmin }
})

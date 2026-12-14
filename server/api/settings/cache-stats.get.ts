import { getDb } from '../../utils/db'
import { DEFAULT_LOCATION_RADIUS_METERS } from '../../utils/locationMatcher'
import { resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event)
  const db = await getDb()

  const scopeSql = actor.isAdmin
    ? SYSTEM_LOCATION_SQL_EXPR
    : `(${SYSTEM_LOCATION_SQL_EXPR} OR lc.user_id = ?)`
  const scopeParams = actor.isAdmin ? [] : [actor.userId]

  try {
    const totalRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache lc LEFT JOIN user u ON lc.user_id = u.id WHERE ${scopeSql}`,
      scopeParams
    )
    const kakaoRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache lc LEFT JOIN user u ON lc.user_id = u.id WHERE ${scopeSql} AND lc.source = 'kakao'`,
      scopeParams
    )
    const osmRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache lc LEFT JOIN user u ON lc.user_id = u.id WHERE ${scopeSql} AND lc.source = 'osm'`,
      scopeParams
    )
    const customRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache lc LEFT JOIN user u ON lc.user_id = u.id WHERE ${scopeSql} AND lc.source = 'custom'`,
      scopeParams
    )
    const personalRow = !actor.isAdmin
      ? await db.get<{ count: number }>(
          'SELECT COUNT(*) as count FROM location_cache WHERE user_id = ?',
          [actor.userId]
        )
      : { count: 0 }

    const recentPlaces = await db.all<Record<string, unknown>>(
      `
      SELECT lc.id, lc.coord_key, lc.title, lc.address, lc.source,
             COALESCE(lc.radius, ?) as radius, lc.user_id,
             UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn,
             lc.updated_at
      FROM location_cache lc
      LEFT JOIN user u ON lc.user_id = u.id
      WHERE ${scopeSql}
      ORDER BY lc.updated_at DESC, lc.id DESC
      LIMIT 10
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, ...scopeParams]
    )

    return {
      success: true,
      totalCount: totalRow?.count || 0,
      kakaoCount: kakaoRow?.count || 0,
      osmCount: osmRow?.count || 0,
      customCount: customRow?.count || 0,
      personalCount: personalRow?.count || 0,
      recentPlaces
    }
  } catch (err: unknown) {
    return {
      success: false,
      totalCount: 0,
      kakaoCount: 0,
      osmCount: 0,
      customCount: 0,
      personalCount: 0,
      recentPlaces: [],
      error: getErrorMessage(err)
    }
  }
})

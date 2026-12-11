import { getDb } from '../../utils/db';
import { DEFAULT_LOCATION_RADIUS_METERS } from '../../utils/locationMatcher';
import { resolveLocationActor } from '../../utils/security';

export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event);
  const db = await getDb();

  const scopeSql = actor.userId ? '(user_id IS NULL OR user_id = ?)' : 'user_id IS NULL';
  const scopeParams = actor.userId ? [actor.userId] : [];

  try {
    const totalRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache WHERE ${scopeSql}`,
      scopeParams
    );
    const kakaoRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache WHERE ${scopeSql} AND source = 'kakao'`,
      scopeParams
    );
    const osmRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache WHERE ${scopeSql} AND source = 'osm'`,
      scopeParams
    );
    const customRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache WHERE ${scopeSql} AND source = 'custom'`,
      scopeParams
    );
    const personalRow = actor.userId
      ? await db.get<{ count: number }>(
          'SELECT COUNT(*) as count FROM location_cache WHERE user_id = ?',
          [actor.userId]
        )
      : { count: 0 };

    const recentPlaces = await db.all<any>(
      `
      SELECT id, coord_key, title, address, source, COALESCE(radius, ?) as radius, user_id, updated_at
      FROM location_cache
      WHERE ${scopeSql}
      ORDER BY updated_at DESC, id DESC
      LIMIT 10
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, ...scopeParams]
    );

    return {
      success: true,
      totalCount: totalRow?.count || 0,
      kakaoCount: kakaoRow?.count || 0,
      osmCount: osmRow?.count || 0,
      customCount: customRow?.count || 0,
      personalCount: personalRow?.count || 0,
      recentPlaces
    };
  } catch (err: any) {
    return {
      success: false,
      totalCount: 0,
      kakaoCount: 0,
      osmCount: 0,
      customCount: 0,
      personalCount: 0,
      recentPlaces: [],
      error: err.message
    };
  }
});

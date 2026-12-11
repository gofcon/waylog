import { getDb } from '../../utils/db';
import { DEFAULT_LOCATION_RADIUS_METERS } from '../../utils/locationMatcher';

export default defineEventHandler(async () => {
  const db = await getDb();

  try {
    const totalRow = await db.get<{ count: number }>('SELECT COUNT(*) as count FROM location_cache');
    const kakaoRow = await db.get<{ count: number }>("SELECT COUNT(*) as count FROM location_cache WHERE source = 'kakao'");
    const osmRow = await db.get<{ count: number }>("SELECT COUNT(*) as count FROM location_cache WHERE source = 'osm'");
    const customRow = await db.get<{ count: number }>("SELECT COUNT(*) as count FROM location_cache WHERE source = 'custom'");

    const recentPlaces = await db.all<any>(
      `
      SELECT id, coord_key, title, address, source, COALESCE(radius, ?) as radius, updated_at
      FROM location_cache
      ORDER BY updated_at DESC, id DESC
      LIMIT 10
    `,
      [DEFAULT_LOCATION_RADIUS_METERS]
    );

    return {
      success: true,
      totalCount: totalRow?.count || 0,
      kakaoCount: kakaoRow?.count || 0,
      osmCount: osmRow?.count || 0,
      customCount: customRow?.count || 0,
      recentPlaces
    };
  } catch (err: any) {
    return {
      success: false,
      totalCount: 0,
      kakaoCount: 0,
      osmCount: 0,
      customCount: 0,
      recentPlaces: [],
      error: err.message
    };
  }
});

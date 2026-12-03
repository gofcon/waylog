import { getDb } from '../../utils/db';

export default defineEventHandler(() => {
  const db = getDb();

  try {
    const totalRow = db.prepare('SELECT COUNT(*) as count FROM location_cache').get() as { count: number };
    const kakaoRow = db.prepare("SELECT COUNT(*) as count FROM location_cache WHERE source = 'kakao'").get() as { count: number };
    const osmRow = db.prepare("SELECT COUNT(*) as count FROM location_cache WHERE source = 'osm'").get() as { count: number };

    const recentPlaces = db.prepare(`
      SELECT coord_key, title, address, source, updated_at
      FROM location_cache
      ORDER BY updated_at DESC
      LIMIT 10
    `).all() as any[];

    return {
      success: true,
      totalCount: totalRow?.count || 0,
      kakaoCount: kakaoRow?.count || 0,
      osmCount: osmRow?.count || 0,
      recentPlaces
    };
  } catch (err: any) {
    return {
      success: false,
      totalCount: 0,
      kakaoCount: 0,
      osmCount: 0,
      recentPlaces: [],
      error: err.message
    };
  }
});

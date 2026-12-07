import { getDb } from '../../utils/db';
import { DEFAULT_LOCATION_RADIUS_METERS } from '../../utils/locationMatcher';

export default defineEventHandler((event) => {
  const query = getQuery(event);
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const source = typeof query.source === 'string' ? query.source.trim() : 'all';
  const page = Math.max(1, parseInt(query.page as string, 10) || 1);
  const limit = query.limit === 'all' ? 1000 : Math.max(1, Math.min(200, parseInt(query.limit as string, 10) || 25));
  const offset = (page - 1) * limit;

  const db = getDb();

  try {
    let whereClause = '1=1';
    const params: any[] = [];

    if (search) {
      whereClause += ' AND (title LIKE ? OR address LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (source && source !== 'all') {
      whereClause += ' AND source = ?';
      params.push(source);
    }

    const countRow = db.prepare(`SELECT COUNT(*) as count FROM location_cache WHERE ${whereClause}`).get(...params) as { count: number };
    const total = countRow?.count || 0;

    const list = db.prepare(`
      SELECT coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, created_at, updated_at
      FROM location_cache
      WHERE ${whereClause}
      ORDER BY updated_at DESC
      LIMIT ? OFFSET ?
    `).all(DEFAULT_LOCATION_RADIUS_METERS, ...params, limit, offset) as any[];

    return {
      success: true,
      list,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  } catch (err: any) {
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 조회 실패: ${err.message}`
    });
  }
});

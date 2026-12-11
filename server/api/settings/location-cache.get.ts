import { getDb } from '../../utils/db';
import { DEFAULT_LOCATION_RADIUS_METERS } from '../../utils/locationMatcher';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const source = typeof query.source === 'string' ? query.source.trim() : 'all';
  const page = Math.max(1, parseInt(query.page as string, 10) || 1);
  const limit = query.limit === 'all' ? 1000 : Math.max(1, Math.min(200, parseInt(query.limit as string, 10) || 25));
  const offset = (page - 1) * limit;

  const db = await getDb();

  try {
    let whereClause = '1=1';
    const params: any[] = [];

    if (search) {
      const numericId = search.replace(/^#/, '');
      if (/^\d+$/.test(numericId)) {
        whereClause += ' AND (id = ? OR title LIKE ? OR address LIKE ?)';
        params.push(Number(numericId), `%${search}%`, `%${search}%`);
      } else {
        whereClause += ' AND (title LIKE ? OR address LIKE ?)';
        params.push(`%${search}%`, `%${search}%`);
      }
    }

    if (source && source !== 'all') {
      whereClause += ' AND source = ?';
      params.push(source);
    }

    const countRow = await db.get<{ count: number }>(
      `SELECT COUNT(*) as count FROM location_cache WHERE ${whereClause}`,
      params
    );
    const total = countRow?.count || 0;

    const list = await db.all<any>(
      `
      SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, created_at, updated_at
      FROM location_cache
      WHERE ${whereClause}
      ORDER BY updated_at DESC, id DESC
      LIMIT ? OFFSET ?
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, ...params, limit, offset]
    );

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

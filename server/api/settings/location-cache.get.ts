import { getDb } from '../../utils/db';
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  groupLocationsByRadius
} from '../../utils/locationMatcher';
import { resolveLocationActor } from '../../utils/security';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const source = typeof query.source === 'string' ? query.source.trim() : 'all';
  const scope = typeof query.scope === 'string' ? query.scope.trim() : 'all';
  const grouped = query.grouped !== 'false';
  const page = Math.max(1, parseInt(query.page as string, 10) || 1);
  const limit = query.limit === 'all' ? 1000 : Math.max(1, Math.min(200, parseInt(query.limit as string, 10) || 25));
  const offset = (page - 1) * limit;

  const actor = await resolveLocationActor(event);
  const db = await getDb();

  try {
    let whereClause = '1=1';
    const params: any[] = [];

    // 사용자 가시성 격리: 시스템 공용(user_id IS NULL) + 현재 로그인 사용자의 개인 커스텀(user_id = actor.userId)만 조회
    if (actor.userId) {
      if (scope === 'personal') {
        whereClause += ' AND user_id = ?';
        params.push(actor.userId);
      } else if (scope === 'system') {
        whereClause += ' AND user_id IS NULL';
      } else {
        whereClause += ' AND (user_id IS NULL OR user_id = ?)';
        params.push(actor.userId);
      }
    } else {
      if (scope === 'personal') {
        whereClause += ' AND 1=0';
      } else {
        whereClause += ' AND user_id IS NULL';
      }
    }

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

    if (!grouped) {
      const countRow = await db.get<{ count: number }>(
        `SELECT COUNT(*) as count FROM location_cache WHERE ${whereClause}`,
        params
      );
      const total = countRow?.count || 0;
      const rawList = await db.all<any>(
        `
        SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, user_id, created_at, updated_at
        FROM location_cache
        WHERE ${whereClause}
        ORDER BY updated_at DESC, id DESC
        LIMIT ? OFFSET ?
      `,
        [DEFAULT_LOCATION_RADIUS_METERS, ...params, limit, offset]
      );

      const list = rawList.map((row: any) => ({
        ...row,
        scope: row.user_id ? 'personal' : 'system'
      }));

      return {
        success: true,
        list,
        total,
        totalGroups: total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        currentUserId: actor.userId,
        isAdmin: actor.isAdmin
      };
    }

    // 반경(radius) 기반 트리 그룹핑 (개인 커스텀이 시스템 공용보다 우선 부모로 배치)
    const rawRows = await db.all<any>(
      `
      SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, user_id, created_at, updated_at
      FROM location_cache
      WHERE ${whereClause}
      ORDER BY updated_at DESC, id DESC
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, ...params]
    );

    const allRows = rawRows.map((row: any) => ({
      ...row,
      scope: row.user_id ? 'personal' : 'system'
    }));

    const groups = groupLocationsByRadius(allRows, actor.userId);
    const total = allRows.length;
    const totalGroups = groups.length;
    const pagedGroups = groups.slice(offset, offset + limit).map(g => ({
      ...g.parent,
      children: g.children,
      group_size: g.group_size
    }));

    return {
      success: true,
      list: pagedGroups,
      total,
      totalGroups,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalGroups / limit)),
      currentUserId: actor.userId,
      isAdmin: actor.isAdmin
    };
  } catch (err: any) {
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 조회 실패: ${err.message}`
    });
  }
});

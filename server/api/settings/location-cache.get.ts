import type { SavedLocationCandidate } from '../../utils/locationMatcher'
import { getDb } from '../../utils/db'
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  groupLocationsByRadius,
  isSystemLocationCandidate
} from '../../utils/locationMatcher'
import { resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  const source = typeof query.source === 'string' ? query.source.trim() : 'all'
  const scope = typeof query.scope === 'string' ? query.scope.trim() : 'all'
  const grouped = query.grouped !== 'false'
  const page = Math.max(1, parseInt(query.page as string, 10) || 1)
  const limit = query.limit === 'all' ? 1000 : Math.max(1, Math.min(200, parseInt(query.limit as string, 10) || 25))
  const offset = (page - 1) * limit

  const actor = await resolveLocationActor(event)
  const db = await getDb()

  try {
    let whereClause = '1=1'
    const params: SqlArg[] = []

    // 사용자 가시성 격리 (user.admin_yn 기준):
    // - 관리자(admin_yn = 'Y'): 시스템 공용(admin 소유) 위치 조회
    // - 일반 사용자(admin_yn = 'N'): 시스템 공용(admin 소유) + 본인 개인 커스텀(lc.user_id = actor.userId)만 조회
    if (actor.isAdmin) {
      if (scope === 'personal') {
        whereClause += ' AND 1=0'
      } else {
        whereClause += ` AND ${SYSTEM_LOCATION_SQL_EXPR}`
      }
    } else {
      if (scope === 'personal') {
        whereClause += ` AND lc.user_id = ? AND NOT ${SYSTEM_LOCATION_SQL_EXPR}`
        params.push(actor.userId)
      } else if (scope === 'system') {
        whereClause += ` AND ${SYSTEM_LOCATION_SQL_EXPR}`
      } else {
        whereClause += ` AND (${SYSTEM_LOCATION_SQL_EXPR} OR lc.user_id = ?)`
        params.push(actor.userId)
      }
    }

    if (search) {
      const numericId = search.replace(/^#/, '')
      if (/^\d+$/.test(numericId)) {
        whereClause += ' AND (lc.id = ? OR lc.title LIKE ? OR lc.address LIKE ?)'
        params.push(Number(numericId), `%${search}%`, `%${search}%`)
      } else {
        whereClause += ' AND (lc.title LIKE ? OR lc.address LIKE ?)'
        params.push(`%${search}%`, `%${search}%`)
      }
    }

    if (source && source !== 'all') {
      whereClause += ' AND lc.source = ?'
      params.push(source)
    }

    const annotateRow = (row: SavedLocationCandidate & { created_at?: string, updated_at?: string }) => {
      const isSystem = isSystemLocationCandidate(row)
      return {
        ...row,
        owner_admin_yn: isSystem ? ('Y' as const) : ('N' as const),
        scope: isSystem ? ('system' as const) : ('personal' as const)
      }
    }

    if (!grouped) {
      const countRow = await db.get<{ count: number }>(
        `SELECT COUNT(*) as count FROM location_cache lc LEFT JOIN user u ON lc.user_id = u.id WHERE ${whereClause}`,
        params
      )
      const total = countRow?.count || 0
      const rawList = await db.all<SavedLocationCandidate & { created_at?: string, updated_at?: string }>(
        `
        SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
               COALESCE(lc.radius, ?) as radius, lc.user_id,
               UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn,
               lc.created_at, lc.updated_at
        FROM location_cache lc
        LEFT JOIN user u ON lc.user_id = u.id
        WHERE ${whereClause}
        ORDER BY lc.updated_at DESC, lc.id DESC
        LIMIT ? OFFSET ?
      `,
        [DEFAULT_LOCATION_RADIUS_METERS, ...params, limit, offset]
      )

      const list = rawList.map(annotateRow)

      return {
        success: true,
        list,
        total,
        totalGroups: total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        currentUserId: actor.userId,
        isAdmin: actor.isAdmin,
        adminYn: actor.adminYn,
        isAuthenticated: actor.isAuthenticated
      }
    }

    // 반경(radius) 기반 트리 그룹핑 (일반 사용자의 개인 커스텀이 관리자 시스템 공용보다 우선 부모로 배치)
    const rawRows = await db.all<SavedLocationCandidate & { created_at?: string, updated_at?: string }>(
      `
      SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
             COALESCE(lc.radius, ?) as radius, lc.user_id,
             UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn,
             lc.created_at, lc.updated_at
      FROM location_cache lc
      LEFT JOIN user u ON lc.user_id = u.id
      WHERE ${whereClause}
      ORDER BY lc.updated_at DESC, lc.id DESC
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, ...params]
    )

    const allRows = rawRows.map(annotateRow)
    const groups = groupLocationsByRadius(allRows, actor.userId)
    const total = allRows.length
    const totalGroups = groups.length
    const pagedGroups = groups.slice(offset, offset + limit).map(g => ({
      ...g.parent,
      children: g.children,
      group_size: g.group_size
    }))

    return {
      success: true,
      list: pagedGroups,
      total,
      totalGroups,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalGroups / limit)),
      currentUserId: actor.userId,
      isAdmin: actor.isAdmin,
      adminYn: actor.adminYn,
      isAuthenticated: actor.isAuthenticated
    }
  } catch (err: unknown) {
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 조회 실패: ${getErrorMessage(err)}`
    })
  }
})

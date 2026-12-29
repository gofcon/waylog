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
  // all: 전체 · none: 묶음 없는 장소 · name:<이름>: 그 묶음만
  const group = typeof query.group === 'string' ? query.group.trim() : 'all'
  const scope = typeof query.scope === 'string' ? query.scope.trim() : 'all'
  const owntracksExportOnly = query.owntracks_export === '1' || query.owntracks_export === 'true'
  const grouped = query.grouped !== 'false'
  const page = Math.max(1, parseInt(query.page as string, 10) || 1)
  const limit = query.limit === 'all' ? 1000 : Math.max(1, Math.min(200, parseInt(query.limit as string, 10) || 25))
  const offset = (page - 1) * limit

  const actor = await resolveLocationActor(event)
  const db = await getDb()

  try {
    // 활성 조직이 있으면 본인 장소를 조직에 공유 가능
    const canShareWithOrg = Boolean(actor.activeOrgId)

    let whereClause = '1=1'
    const params: SqlArg[] = []

    // 3단계 가시성 격리 (개인 > 조직 공유 > 시스템 공용):
    // - 관리자(admin_yn = 'Y'): 시스템 공용 + 활성 조직 공유 위치 조회
    // - 일반 사용자(admin_yn = 'N'): 시스템 공용 + 활성 조직 공유 + 본인 개인 커스텀 조회
    if (scope === 'org') {
      if (actor.activeOrgId) {
        whereClause += ' AND lc.organization_id = ?'
        params.push(actor.activeOrgId)
      } else {
        whereClause += ' AND 1=0'
      }
    } else if (actor.isAdmin) {
      if (scope === 'personal') {
        whereClause += ' AND 1=0'
      } else if (scope === 'system') {
        whereClause += ` AND ${SYSTEM_LOCATION_SQL_EXPR} AND (lc.organization_id IS NULL OR TRIM(lc.organization_id) = '')`
      } else if (actor.activeOrgId) {
        whereClause += ` AND (${SYSTEM_LOCATION_SQL_EXPR} OR lc.organization_id = ?)`
        params.push(actor.activeOrgId)
      } else {
        whereClause += ` AND ${SYSTEM_LOCATION_SQL_EXPR}`
      }
    } else {
      if (scope === 'personal') {
        whereClause += ` AND lc.user_id = ? AND NOT ${SYSTEM_LOCATION_SQL_EXPR} AND (lc.organization_id IS NULL OR TRIM(lc.organization_id) = '')`
        params.push(actor.userId)
      } else if (scope === 'system') {
        whereClause += ` AND ${SYSTEM_LOCATION_SQL_EXPR} AND (lc.organization_id IS NULL OR TRIM(lc.organization_id) = '')`
      } else if (actor.activeOrgId) {
        whereClause += ` AND (${SYSTEM_LOCATION_SQL_EXPR} OR lc.user_id = ? OR lc.organization_id = ?)`
        params.push(actor.userId, actor.activeOrgId)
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

    if (group === 'none') {
      whereClause += ' AND lc.id NOT IN (SELECT location_id FROM location_cache_groups)'
    } else if (group.startsWith('name:')) {
      whereClause += ' AND lc.id IN (SELECT location_id FROM location_cache_groups WHERE group_name = ?)'
      params.push(group.slice(5))
    }

    // 사용자별 OwnTracks 내보내기(주요 장소) 명시 설정(enabled=1/0) 별도 조회 후 메모리 매칭 (Turso 상관 서브쿼리 회피)
    const exportRows = await db.all<{ location_id: number, enabled: number }>(
      'SELECT location_id, COALESCE(enabled, 1) as enabled FROM user_owntracks_places WHERE user_id = ?',
      [actor.userId]
    )
    const exportPrefMap = new Map<number, number>(
      exportRows.map(r => [Number(r.location_id), Number(r.enabled) ? 1 : 0])
    )

    const annotateRow = (row: SavedLocationCandidate & { created_at?: string, updated_at?: string }) => {
      const isOrgShared = Boolean(actor.activeOrgId && row.organization_id === actor.activeOrgId)
      const isSystem = !isOrgShared && isSystemLocationCandidate(row)
      const resolvedScope: 'org' | 'system' | 'personal' = isOrgShared
        ? 'org'
        : isSystem
          ? 'system'
          : 'personal'

      const explicitPref = exportPrefMap.get(Number(row.id))
      const owntracksExport = explicitPref !== undefined
        ? explicitPref
        : (isOrgShared ? 1 : 0)
      const owntracksExportInherited = explicitPref === undefined && isOrgShared

      return {
        ...row,
        owner_admin_yn: isSystem ? ('Y' as const) : ('N' as const),
        scope: resolvedScope,
        owntracks_export: owntracksExport,
        owntracks_export_inherited: owntracksExportInherited
      }
    }

    if (!grouped) {
      if (owntracksExportOnly) {
        // 조직 공유 상속 항목까지 포함해 정확히 필터링하기 위해 전체 후보를 로드 후 메모리 필터
        const rawAll = await db.all<SavedLocationCandidate & { created_at?: string, updated_at?: string }>(
          `
          SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
                 COALESCE(lc.radius, ?) as radius, lc.user_id, lc.organization_id,
                 UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn,
                 lc.created_at, lc.updated_at
          FROM location_cache lc
          LEFT JOIN user u ON lc.user_id = u.id
          WHERE ${whereClause}
          ORDER BY lc.updated_at DESC, lc.id DESC
        `,
          [DEFAULT_LOCATION_RADIUS_METERS, ...params]
        )
        const filtered = rawAll.map(annotateRow).filter(r => r.owntracks_export === 1)
        const total = filtered.length
        const paged = filtered.slice(offset, offset + limit)

        return {
          success: true,
          list: paged,
          total,
          totalGroups: total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
          currentUserId: actor.userId,
          activeOrgId: actor.activeOrgId,
          canShareWithOrg,
          isAdmin: actor.isAdmin,
          adminYn: actor.adminYn,
          isAuthenticated: actor.isAuthenticated
        }
      }

      const countRow = await db.get<{ count: number }>(
        `SELECT COUNT(*) as count FROM location_cache lc LEFT JOIN user u ON lc.user_id = u.id WHERE ${whereClause}`,
        params
      )
      const total = countRow?.count || 0
      const rawList = await db.all<SavedLocationCandidate & { created_at?: string, updated_at?: string }>(
        `
        SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
               COALESCE(lc.radius, ?) as radius, lc.user_id, lc.organization_id,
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
        activeOrgId: actor.activeOrgId,
        canShareWithOrg,
        isAdmin: actor.isAdmin,
        adminYn: actor.adminYn,
        isAuthenticated: actor.isAuthenticated
      }
    }

    // 반경(radius) 기반 트리 그룹핑 (개인 커스텀 > 조직 공유 > 시스템 공용 우선순위)
    const rawRows = await db.all<SavedLocationCandidate & { created_at?: string, updated_at?: string }>(
      `
      SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
             COALESCE(lc.radius, ?) as radius, lc.user_id, lc.organization_id,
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
    const groups = groupLocationsByRadius(allRows, actor.userId, actor.activeOrgId)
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
      activeOrgId: actor.activeOrgId,
      canShareWithOrg,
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

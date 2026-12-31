import { getDb } from '../../utils/db'
import {
  groupLocationsByRadius,
  isSystemLocationCandidate
} from '../../utils/locationMatcher'
import { loadVisibleGroups, PLACE_SELECT_SQL, PRIVATE_ORG_ID, visiblePlaceCondition, type PlaceRow } from '../../utils/placeStore'
import { resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  const source = typeof query.source === 'string' ? query.source.trim() : 'all'
  // all: 전체 · none: 그룹 없는 장소 · uid:<그룹 번호>: 그 그룹만
  const group = typeof query.group === 'string' ? query.group.trim() : 'all'
  const scope = typeof query.scope === 'string' ? query.scope.trim() : 'all'
  const grouped = query.grouped !== 'false'
  const page = Math.max(1, parseInt(query.page as string, 10) || 1)
  const limit = query.limit === 'all' ? 1000 : Math.max(1, Math.min(200, parseInt(query.limit as string, 10) || 25))
  const offset = (page - 1) * limit

  const actor = await resolveLocationActor(event)
  const db = await getDb()

  try {
    // 활성 조직이 있으면 본인 장소를 조직에 공유 가능
    const canShareWithOrg = Boolean(actor.activeOrgId)

    // 가시성: 시스템 공용 + 내 장소 + 활성 조직이 공유한 장소. 내가 이름을 고친 원본은 고친 내 장소로 대신함
    const visible = visiblePlaceCondition({ userId: actor.userId, orgIds: actor.activeOrgId ? [actor.activeOrgId] : [] })
    let whereClause = visible.sql
    const params: SqlArg[] = [...visible.args]

    if (scope === 'org') {
      whereClause += ' AND lc.organization_id = ?'
      params.push(actor.activeOrgId ?? '')
    } else if (scope === 'personal') {
      // 내 장소와 조직에서 공유한 장소 (시스템 공용이 아닌 것 모두)
      whereClause += ` AND (NOT ${SYSTEM_LOCATION_SQL_EXPR} OR lc.organization_id != ?)`
      params.push(PRIVATE_ORG_ID)
    } else if (scope === 'system') {
      whereClause += ` AND ${SYSTEM_LOCATION_SQL_EXPR} AND lc.organization_id = ?`
      params.push(PRIVATE_ORG_ID)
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

    if (group !== 'all') {
      const groups = await loadVisibleGroups(db, actor.userId)
      const wanted = group === 'none' ? groups : groups.filter(g => `uid:${g.uid}` === group)
      // 번호는 정수로 바꾼 값만 넣음
      const itemsSql = `SELECT location_id FROM place_group_items WHERE group_id IN (${wanted.map(g => Number(g.id)).join(', ') || '0'})`
      whereClause += group === 'none'
        ? ` AND lc.id NOT IN (${itemsSql})`
        // 그룹에 든 장소의 이름을 고쳤으면 고친 내 장소가 나옴
        : ` AND (lc.id IN (${itemsSql}) OR (lc.user_id = ? AND lc.base_uid IN (SELECT uid FROM location_cache WHERE uid IS NOT NULL AND id IN (${itemsSql}))))`
      if (group !== 'none') params.push(actor.userId)
    }

    const annotateRow = (row: PlaceRow) => {
      const isOrgShared = Boolean(actor.activeOrgId && row.organization_id === actor.activeOrgId)
      const isSystem = !isOrgShared && isSystemLocationCandidate(row)
      const resolvedScope: 'org' | 'system' | 'personal' = isOrgShared
        ? 'org'
        : isSystem
          ? 'system'
          : 'personal'

      return {
        ...row,
        owner_admin_yn: isSystem ? ('Y' as const) : ('N' as const),
        scope: resolvedScope,
        editable: row.user_id === actor.userId || (actor.isAdmin && isSystemLocationCandidate(row))
      }
    }

    if (!grouped) {
      const countRow = await db.get<{ count: number }>(
        `SELECT COUNT(*) as count FROM location_cache lc LEFT JOIN user u ON lc.user_id = u.id WHERE ${whereClause}`,
        params
      )
      const total = countRow?.count || 0
      const rawList = await db.all<PlaceRow>(
        `${PLACE_SELECT_SQL} WHERE ${whereClause}
        ORDER BY lc.updated_at DESC, lc.id DESC
        LIMIT ? OFFSET ?
      `,
        [...params, limit, offset]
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
    const rawRows = await db.all<PlaceRow>(
      `${PLACE_SELECT_SQL} WHERE ${whereClause}
      ORDER BY lc.updated_at DESC, lc.id DESC
    `,
      [...params]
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

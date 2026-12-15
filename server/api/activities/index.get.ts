import { getTodayKst } from '#shared/utils/date'
import type { FamilyMember } from '#shared/types/domain'
import { attachDeviceMetaToEvents } from '../../utils/deviceMatcher'
import { attachPhotosToEvents } from '../../utils/photoStorage'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const type = (query.type as string) || 'all' // 'all' | 'timeline' | 'messages' | 'browse'
  const dateFilter = query.date as string // 'YYYY-MM-DD' or undefined
  const userFilter = query.userId as string // 'all' | 'unassigned' | specific userId
  const onlyUnreflected = query.unreflected === 'true'
  const sortParam = (query.sort as string) || 'asc'
  const sortDirection = sortParam.toLowerCase() === 'desc' ? 'DESC' : 'ASC'

  const [db, session] = await Promise.all([
    getDb(),
    auth.api.getSession({ headers: event.headers }).catch(() => null)
  ])

  const activeOrgId = (query.orgId as string) || session?.session?.activeOrganizationId || null

  // 1. 전체 존재하는 날짜 목록 쿼리 준비
  let dateQuerySql = `
    SELECT DISTINCT journal_date 
    FROM timeline_events 
    WHERE journal_date IS NOT NULL
  `
  const dateParams: SqlArg[] = []

  if (activeOrgId) {
    dateQuerySql += ` AND (
      user_id IN (SELECT userId FROM member WHERE organizationId = ?)
      OR user_id IS NULL
      OR device_id IN (SELECT device_id FROM user_devices WHERE organization_id = ?)
    )`
    dateParams.push(activeOrgId, activeOrgId)
  }

  if (type === 'timeline') {
    dateQuerySql += ` AND source IN ('timeline', 'owntracks')`
  } else if (type === 'messages') {
    dateQuerySql += ` AND source IN ('whatsapp', 'telegram', 'card', 'manual')`
  } else if (type === 'browse') {
    dateQuerySql += ` AND (source = 'chrome' OR category = 'browse')`
  }
  if (userFilter && userFilter !== 'all') {
    if (userFilter === 'unassigned') {
      dateQuerySql += ` AND user_id IS NULL`
    } else {
      dateQuerySql += ` AND user_id = ?`
      dateParams.push(userFilter)
    }
  }
  dateQuerySql += ` ORDER BY journal_date DESC`

  // 2. 해당 조건의 이벤트 조회 헬퍼
  const fetchEvents = (targetDate?: string) => {
    let sql = `
      SELECT 
        e.*, 
        j.content as journal_content, 
        j.title as journal_title,
        u.name as user_name,
        u.email as user_email,
        u.image as user_image
      FROM timeline_events e
      LEFT JOIN journals j ON e.journal_date = j.date
      LEFT JOIN user u ON e.user_id = u.id
      WHERE 1=1
    `
    const params: SqlArg[] = []

    // 활성 조직이 지정되어 있는 경우: 조직 멤버의 이벤트, 미지정 이벤트, 또는 조직 기기 이벤트 필터링
    if (activeOrgId) {
      sql += ` AND (
        e.user_id IN (SELECT userId FROM member WHERE organizationId = ?)
        OR e.user_id IS NULL
        OR (e.device_id IS NOT NULL AND e.device_id != '' AND e.device_id IN (SELECT device_id FROM user_devices WHERE organization_id = ?))
        OR (e.device_id IS NOT NULL AND e.device_id != '' AND LOWER(e.device_id) IN (SELECT LOWER(tracker_id) FROM user_devices WHERE organization_id = ? AND tracker_id IS NOT NULL AND tracker_id != ''))
      )`
      params.push(activeOrgId, activeOrgId, activeOrgId)
    }

    if (type === 'timeline') {
      sql += ` AND e.source IN ('timeline', 'owntracks')`
    } else if (type === 'messages') {
      sql += ` AND e.source IN ('whatsapp', 'telegram', 'card', 'manual')`
    } else if (type === 'browse') {
      sql += ` AND (e.source = 'chrome' OR e.category = 'browse')`
    }

    if (targetDate) {
      sql += ` AND e.journal_date = ?`
      params.push(targetDate)
    }

    if (userFilter && userFilter !== 'all') {
      if (userFilter === 'unassigned') {
        sql += ` AND e.user_id IS NULL`
      } else {
        sql += ` AND e.user_id = ?`
        params.push(userFilter)
      }
    }

    sql += ` ORDER BY e.timestamp ASC LIMIT 1000`
    return db.all<RawTimelineRow>(sql, params)
  }

  // 3. 구성원 목록 조회 헬퍼 (활성 조직이 있으면 조직 멤버, 없으면 전체 사용자)
  const fetchFamilyMembers = (): Promise<FamilyMember[]> => {
    if (activeOrgId) {
      return db.all<FamilyMember>(`
        SELECT 
          u.id, 
          u.name, 
          u.email, 
          u.image,
          m.role,
          d.color,
          d.device_name
        FROM member m
        JOIN user u ON m.userId = u.id
        LEFT JOIN user_devices d ON u.id = d.user_id AND (d.organization_id = ? OR d.organization_id IS NULL)
        WHERE m.organizationId = ?
        GROUP BY u.id
        ORDER BY 
          CASE m.role 
            WHEN 'owner' THEN 1 
            WHEN 'admin' THEN 2 
            ELSE 3 
          END,
          u.createdAt ASC
      `, [activeOrgId, activeOrgId])
    }
    return db.all<FamilyMember>(`
      SELECT 
        u.id, 
        u.name, 
        u.email, 
        u.image,
        'owner' as role,
        d.color,
        d.device_name
      FROM user u
      LEFT JOIN user_devices d ON u.id = d.user_id
      GROUP BY u.id
      ORDER BY u.createdAt ASC
    `)
  }

  // 날짜가 명시된 경우 3개 쿼리를 모두 1회 왕복으로 병렬 실행
  const clientToday = (query.today as string) || getTodayKst()
  let allDates: string[]
  let resolvedDate = dateFilter
  let rows: RawTimelineRow[]
  let familyMembers: FamilyMember[]

  if (dateFilter !== 'auto') {
    const [allDateRows, fetchedRows, fetchedMembers] = await Promise.all([
      db.all<{ journal_date: string }>(dateQuerySql, dateParams),
      fetchEvents(dateFilter),
      fetchFamilyMembers()
    ])
    allDates = allDateRows.map(r => r.journal_date)
    rows = fetchedRows
    familyMembers = fetchedMembers
  } else {
    const [allDateRows, fetchedMembers] = await Promise.all([
      db.all<{ journal_date: string }>(dateQuerySql, dateParams),
      fetchFamilyMembers()
    ])
    allDates = allDateRows.map(r => r.journal_date)
    familyMembers = fetchedMembers

    // 스마트 날짜 결정: 'auto' 요청 시 오늘 데이터가 있으면 오늘, 없으면 가장 최근 데이터가 있는 날짜로 자동 선택
    if (allDates.includes(clientToday)) {
      resolvedDate = clientToday
    } else if (allDates.length > 0) {
      resolvedDate = allDates[0]
    } else {
      resolvedDate = clientToday
    }
    rows = await fetchEvents(resolvedDate)
  }

  // 4. 노드 정교화 (중복 제거, 이동/체류 구간 내 단순 경로 브레드크럼 흡수, 정확한 소요/체류시간 산출)
  const activities = refineTimelineEvents(rows)

  // 사용자가 요청한 정렬 방향 반영
  if (sortDirection === 'DESC') {
    activities.reverse()
  }

  const filtered = onlyUnreflected
    ? activities.filter(a => !a.isIncludedInJournal)
    : activities

  // 기기 메타데이터와 사진 메타데이터를 병렬 결합
  await Promise.all([
    attachDeviceMetaToEvents(db, filtered),
    attachPhotosToEvents(db, filtered)
  ])

  return {
    totalCount: activities.length,
    filteredCount: filtered.length,
    activities: filtered,
    allDates,
    selectedDate: resolvedDate || '',
    familyMembers,
    activeOrgId
  }
})

import { markModifiableEvents, resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import { applyViewerAppliedState } from '../../utils/journalStore'
import { sourceListSql, VISIT_SOURCES } from '#shared/utils/eventSources'
import { getTodayKst } from '#shared/utils/date'
import type { FamilyMember } from '#shared/types/domain'
import { attachOwnerColorToEvents } from '../../utils/eventOwnerColor'
import { attachPhotosToEvents } from '../../utils/photoStorage'
import { attachNodeLinks } from '../../utils/nodeLinks'
import { MESSAGE_SOURCES_SQL, aiEventCondition } from '../../utils/aiEvents'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const type = (query.type as string) || 'all' // 'all' | 'timeline' | 'messages' | 'browse' | 'ai'
  const dateFilter = query.date as string // 'YYYY-MM-DD' or undefined
  // 조회 구간 시작일 (date 가 구간의 마지막 날) — 목록 조회 전용, 최대 31일
  const fromRaw = typeof query.from === 'string' ? query.from : ''
  const rangeFrom = /^\d{4}-\d{2}-\d{2}$/.test(fromRaw) && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter || '') && fromRaw < dateFilter
    ? (Date.parse(dateFilter) - Date.parse(fromRaw) > 30 * 86400000
        ? new Date(Date.parse(dateFilter) - 30 * 86400000).toISOString().slice(0, 10)
        : fromRaw)
    : ''
  // 기록 창처럼 하루의 목록만 필요할 때: 날짜 집계 · 구성원 · 사진 · 일기 본문을 빼고 빠르게
  const isLite = query.lite === 'true' && dateFilter !== 'auto'
  const userFilter = query.userId as string // 'all' | specific userId
  const onlyUnreflected = query.unreflected === 'true'
  const sortParam = (query.sort as string) || 'asc'
  const sortDirection = sortParam.toLowerCase() === 'desc' ? 'DESC' : 'ASC'

  // 조회 범위: 요청 orgId(소속 검증) → 세션 활성 조직 → 최초 소속 조직, 조직이 없으면 본인 데이터만
  const [db, scope] = await Promise.all([
    getDb(),
    resolveDataScope(event, (query.orgId as string) || null)
  ])

  const activeOrgId = scope.orgId
  const dateScope = eventScopeCondition('timeline_events', scope)
  const rowScope = eventScopeCondition('e', scope)

  // 1. 전체 존재하는 날짜 목록 쿼리 준비 (모든 날을 읽으므로 AI 화면과 날짜 자동 선택에서만)
  // 날짜마다 원본 기록 개수도 함께 (활동 > AI 날짜 목록용 — 장소는 정교화 전 개수라 화면 개수와 다를 수 있음)
  let dateQuerySql = `
    SELECT journal_date, COUNT(*) AS cnt
    FROM timeline_events 
    WHERE journal_date IS NOT NULL
      AND ${dateScope.sql}
  `
  const dateParams: SqlArg[] = [...dateScope.args]

  // 메시지 · 웹 기록 중 AI 서비스 기록은 AI 화면(type=ai)으로 따로 모음
  const typeCondition = (alias: string) => {
    const p = alias ? `${alias}.` : ''
    const ai = aiEventCondition(alias)
    if (type === 'timeline') return ` AND ${p}source IN ${sourceListSql(VISIT_SOURCES)}`
    if (type === 'messages') return ` AND ${p}source IN ${MESSAGE_SOURCES_SQL} AND NOT ${ai}`
    if (type === 'browse') return ` AND (${p}source = 'chrome' OR ${p}category = 'browse') AND NOT ${ai}`
    if (type === 'ai') return ` AND (${p}source IN ${MESSAGE_SOURCES_SQL} OR ${p}source IN ('chrome', 'ai') OR ${p}category = 'browse') AND ${ai}`
    return ''
  }

  dateQuerySql += typeCondition('')
  if (userFilter && userFilter !== 'all') {
    dateQuerySql += ` AND user_id = ?`
    dateParams.push(userFilter)
  }
  dateQuerySql += ` GROUP BY journal_date ORDER BY journal_date DESC`

  const fetchJournals = (targetDate?: string) => {
    const range = targetDate ? ' AND date BETWEEN ? AND ?' : ''
    return db.all<{ date: string, title: string | null, content: string | null }>(
      `SELECT date, title, content FROM user_journals WHERE user_id = ?${range}`,
      targetDate ? [scope.userId, rangeFrom || targetDate, targetDate] : [scope.userId]
    )
  }

  // 2. 해당 조건의 이벤트 조회 헬퍼
  const fetchEvents = async (targetDate?: string) => {
    let sql = `
      SELECT 
        e.*, 
        u.name as user_name,
        u.email as user_email,
        u.image as user_image
      FROM timeline_events e
      LEFT JOIN user u ON e.user_id = u.id
      WHERE ${rowScope.sql}
    `
    const params: SqlArg[] = [...rowScope.args]

    sql += typeCondition('e')

    if (targetDate && rangeFrom) {
      sql += ` AND e.journal_date BETWEEN ? AND ?`
      params.push(rangeFrom, targetDate)
    } else if (targetDate) {
      sql += ` AND e.journal_date = ?`
      params.push(targetDate)
    }

    if (userFilter && userFilter !== 'all') {
      sql += ` AND e.user_id = ?`
      params.push(userFilter)
    }

    sql += ` ORDER BY e.timestamp ASC LIMIT ${rangeFrom ? 5000 : 1000}`
    // 일기 반영 상태는 요청 사용자 기준으로 다시 계산
    const [rows, journals] = await Promise.all([
      db.all<RawTimelineRow>(sql, params).then(found => applyViewerAppliedState(db, scope.userId, found)),
      isLite ? [] : fetchJournals(targetDate)
    ])
    // 반영 여부 판단에 쓰는 내 일기는 날짜마다 한 번만 읽어 붙임
    const journalOf = new Map(journals.map(journal => [journal.date, journal]))
    for (const row of rows) {
      const journal = journalOf.get(row.journal_date)
      row.journal_content = journal?.content ?? null
      row.journal_title = journal?.title ?? null
    }
    return rows
  }

  // 3. 구성원 목록 조회 헬퍼 (활성 조직이 있으면 조직 멤버, 없으면 본인만)
  const fetchFamilyMembers = (): Promise<FamilyMember[]> => {
    if (activeOrgId) {
      return db.all<FamilyMember>(`
        SELECT 
          u.id, 
          u.name, 
          u.email, 
          u.image,
          m.role,
          NULLIF(TRIM(u.color), '') as color
        FROM member m
        JOIN user u ON m.userId = u.id
        WHERE m.organizationId = ?
        ORDER BY 
          CASE m.role 
            WHEN 'owner' THEN 1 
            WHEN 'admin' THEN 2 
            ELSE 3 
          END,
          u.createdAt ASC
      `, [activeOrgId])
    }
    return db.all<FamilyMember>(`
      SELECT 
        u.id, 
        u.name, 
        u.email, 
        u.image,
        'owner' as role,
        NULLIF(TRIM(u.color), '') as color
      FROM user u
      WHERE u.id = ?
    `, [scope.userId])
  }

  // 날짜가 명시된 경우 3개 쿼리를 모두 1회 왕복으로 병렬 실행
  const clientToday = (query.today as string) || getTodayKst()
  let allDates: string[]
  let dateRows: { journal_date: string, cnt: number }[]
  let resolvedDate = dateFilter
  let rows: RawTimelineRow[]
  let familyMembers: FamilyMember[]

  if (dateFilter !== 'auto') {
    const [allDateRows, fetchedRows, fetchedMembers] = await Promise.all([
      type !== 'ai' ? [] : db.all<{ journal_date: string, cnt: number }>(dateQuerySql, dateParams),
      fetchEvents(dateFilter),
      isLite ? [] : fetchFamilyMembers()
    ])
    dateRows = allDateRows
    allDates = allDateRows.map(r => r.journal_date)
    rows = fetchedRows
    familyMembers = fetchedMembers
  } else {
    const [allDateRows, fetchedMembers] = await Promise.all([
      db.all<{ journal_date: string, cnt: number }>(dateQuerySql, dateParams),
      fetchFamilyMembers()
    ])
    dateRows = allDateRows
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

  // 주인 색과 사진 메타데이터를 병렬 결합
  // 일기 본문은 반영 여부 판단에만 쓰고 화면에는 보내지 않음
  for (const activity of filtered) delete activity.journal_content

  await Promise.all([
    ...(isLite ? [] : [attachOwnerColorToEvents(db, filtered), attachPhotosToEvents(db, filtered, scope.userId)]),
    markModifiableEvents(db, scope, filtered),
    attachNodeLinks(db, filtered, rowScope.sql, rowScope.args)
  ])

  return {
    totalCount: activities.length,
    filteredCount: filtered.length,
    activities: filtered,
    allDates,
    dateCounts: Object.fromEntries(dateRows.map(r => [r.journal_date, Number(r.cnt)])),
    selectedDate: resolvedDate || '',
    rangeFrom: rangeFrom || null,
    familyMembers,
    activeOrgId
  }
})

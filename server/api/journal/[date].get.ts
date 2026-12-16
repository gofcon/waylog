import type { Journal } from '#shared/types/domain'
import { attachDeviceMetaToEvents } from '../../utils/deviceMatcher'
import { attachPhotosToEvents } from '../../utils/photoStorage'

export default defineEventHandler(async (event) => {
  const date = getRouterParam(event, 'date')
  if (!date) {
    throw createError({ statusCode: 400, statusMessage: 'Date parameter is required' })
  }

  const [db, session] = await Promise.all([
    getDb(),
    auth.api.getSession({ headers: event.headers }).catch(() => null)
  ])

  const activeOrgId = session?.session?.activeOrganizationId || null

  // 타임라인 이벤트 목록 조회 (당일 전체 조회 후 숨김 항목은 메모리에서 제외 — 위치 순번 산출용 중복 쿼리 제거)
  let eventsSql = `
    SELECT 
      e.*,
      u.name as user_name,
      u.image as user_image
    FROM timeline_events e
    LEFT JOIN user u ON e.user_id = u.id
    WHERE e.journal_date = ?
  `
  const eventParams: SqlArg[] = [date]
  if (activeOrgId) {
    eventsSql += ` AND (
      e.user_id IN (SELECT userId FROM member WHERE organizationId = ?)
      OR e.user_id IS NULL
      OR (e.device_id IS NOT NULL AND e.device_id != '' AND e.device_id IN (SELECT device_id FROM user_devices WHERE organization_id = ?))
      OR (e.device_id IS NOT NULL AND e.device_id != '' AND LOWER(e.device_id) IN (SELECT LOWER(tracker_id) FROM user_devices WHERE organization_id = ? AND tracker_id IS NOT NULL AND tracker_id != ''))
    )`
    eventParams.push(activeOrgId, activeOrgId, activeOrgId)
  }
  eventsSql += ` ORDER BY e.timestamp ASC`

  // 일기 조회와 당일 타임라인 이벤트 조회를 병렬 실행
  const [journalRow, events] = await Promise.all([
    db.get<Journal>('SELECT * FROM journals WHERE date = ?', [date]),
    db.all<RawTimelineRow>(eventsSql, eventParams)
  ])

  let journal = journalRow
  if (!journal) {
    // 저장된 일기가 없으면 기본 객체 반환
    journal = {
      date,
      title: '',
      content: '',
      weather: 'sunny',
      mood: 'good',
      tags: '',
      isNew: true
    }
  } else {
    journal.isNew = false
  }

  const journalContent = journal?.content || ''

  // 해당 일자의 전체 위치 활동 순번 맵 (Activity 화면 및 전체 지도와 100% 동일한 순번 — 이미 조회한 events 재사용)
  const allDayLocationRows = events.filter(
    e =>
      (e.source === 'timeline' || e.source === 'owntracks')
      && e.lat != null
      && e.lng != null
      && Number(e.lat) !== 0
      && Number(e.lng) !== 0
  )

  const refinedDayLocations = refineTimelineEvents(allDayLocationRows)
  // 지도 마커 순번(#1, #2, ...)은 실제 방문 장소(비-이동 노드)에만 부여하고, 이동 노드는 수단·시간·거리 메타만 전달
  const placeNodes = refinedDayLocations.filter(item => !item.is_activity && !item.is_path)
  const totalPlaces = placeNodes.length
  const placeIndexById = new Map<string, number>()
  placeNodes.forEach((item, idx) => {
    placeIndexById.set(item.id, idx)
  })

  const activityIndexMap = new Map<string, {
    index: number | null
    isStart: boolean
    isEnd: boolean
    durationMinutes: number | null
    isActivity: boolean
    activityType: string | null
    distanceMeters: number | null
  }>()

  refinedDayLocations.forEach((item) => {
    const placeIdx = placeIndexById.get(item.id)
    const isPlace = placeIdx !== undefined
    activityIndexMap.set(item.id, {
      index: isPlace ? placeIdx + 1 : null,
      isStart: isPlace && placeIdx === 0,
      isEnd: isPlace && placeIdx === totalPlaces - 1 && totalPlaces > 1,
      durationMinutes: item.duration_minutes,
      isActivity: item.is_activity,
      activityType: item.activity_type,
      distanceMeters: item.distance_meters
    })
  })

  // JSON 파싱 및 activity 반영 여부 필터링
  // - 수동 등록(manual) 및 결제 내역(card 등)은 항상 타임라인에 표시
  // - 외부 수집 활동(timeline, owntracks, chrome 등)은:
  //   1) 아직 일기 본문이 비어있는 날(!journalContent)은 당일 전체 활동을 보여주어 일기 작성 및 활동 요약 삽입을 지원
  //   2) 일기 본문이 작성된 날은 본문에 언급/반영된 항목만 깔끔하게 노출
  const appliedEvents = events
    .map((ev) => {
      let meta: Record<string, unknown>
      try {
        meta = ev.metadata_json ? JSON.parse(ev.metadata_json) : {}
      } catch {
        meta = {}
      }
      const nodeMeta = activityIndexMap.get(ev.id)
      return {
        ...ev,
        metadata: meta,
        activity_node_number: nodeMeta ? nodeMeta.index : null,
        is_start: nodeMeta ? nodeMeta.isStart : false,
        is_end: nodeMeta ? nodeMeta.isEnd : false,
        duration_minutes: nodeMeta ? nodeMeta.durationMinutes : null,
        is_activity: nodeMeta ? nodeMeta.isActivity : false,
        activity_type: nodeMeta ? nodeMeta.activityType : null,
        distance_meters: nodeMeta ? nodeMeta.distanceMeters : null
      }
    })
    .filter((ev) => {
      if (ev.is_hidden === 1) return false

      // 수동 입력 항목 및 결제 내역은 타임라인에 기본 표시 (WhatsApp·GPS·크롬은 활동 내역에서 선택 반영 시 노출)
      if (
        ev.source !== 'timeline'
        && ev.source !== 'owntracks'
        && ev.source !== 'chrome'
        && ev.source !== 'whatsapp'
      ) {
        return true
      }

      // 1. 이미 일기에 반영(is_applied === 1)된 장소는 일기 본문 글귀를 지우더라도 좌측 타임라인 및 지도에 계속 유지!
      if (ev.is_applied === 1) return true

      // 2. 또는 일기 본문에 명시적인 ID 주석(<!-- id:... -->)이 존재하는 경우 유지
      const hasId = Boolean(ev.id && journalContent.includes(ev.id))
      if (hasId) return true

      // 3. ID 마커가 전혀 없는 수동 작성 일기인 경우에만 [시간 + 장소명]으로 폴백 확인
      if (journalContent) {
        const evTime = ev.timestamp && ev.timestamp.includes('T') ? ev.timestamp.split('T')[1].substring(0, 5) : ''
        const hasAnyIdInJournal = journalContent.includes('<!-- id:')
        if (!hasAnyIdInJournal && evTime) {
          const displayTitle = (ev.custom_title || ev.title || '').trim()
          const isGenericTitle = ['차량 이동', '도보', '이동', '위치 기록', '정지'].includes(ev.title)
          const titleMatches = Boolean(
            !isGenericTitle
            && ((displayTitle && journalContent.includes(displayTitle)) || (ev.title && journalContent.includes(ev.title)))
          )
          return titleMatches && journalContent.includes(evTime)
        }
      }

      return false
    })

  await Promise.all([
    attachDeviceMetaToEvents(db, appliedEvents),
    attachPhotosToEvents(db, appliedEvents)
  ])

  return {
    journal,
    events: appliedEvents
  }
})

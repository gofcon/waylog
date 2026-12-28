import { attachDeviceMetaToEvents } from '../../utils/deviceMatcher'
import { attachPhotosToEvents } from '../../utils/photoStorage'
import { markModifiableEvents, resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import { applyViewerAppliedState, getJournal, resolveJournalOwner } from '../../utils/journalStore'
import { isEventVisibleInJournal } from '../../utils/journalVisibility'
import { buildNodeAliasMap } from '../../utils/nodeLinks'
import { parseDraftMarkdown } from '#shared/utils/storageFolders'
import { getS3ObjectText } from '../../utils/s3Client'
import { getUserStorage } from '../../utils/userStorage'

export default defineEventHandler(async (event) => {
  const date = getRouterParam(event, 'date')
  if (!date) {
    throw createError({ statusCode: 400, statusMessage: 'Date parameter is required' })
  }

  const [db, scope] = await Promise.all([
    getDb(),
    resolveDataScope(event)
  ])
  const eventScope = eventScopeCondition('e', scope)

  // 타임라인 이벤트 목록 조회 (당일 전체 조회 후 숨김 항목은 메모리에서 제외 — 위치 순번 산출용 중복 쿼리 제거)
  let eventsSql = `
    SELECT 
      e.*,
      u.name as user_name,
      u.image as user_image
    FROM timeline_events e
    LEFT JOIN user u ON e.user_id = u.id
    WHERE e.journal_date = ?
      AND ${eventScope.sql}
  `
  const eventParams: SqlArg[] = [date, ...eventScope.args]
  eventsSql += ` ORDER BY e.timestamp ASC`

  // 본인 일기(개인 전용) 조회와 당일 타임라인 이벤트 조회를 병렬 실행
  const owner = await resolveJournalOwner(db, scope.userId)
  const [journalRow, rawEvents] = await Promise.all([
    getJournal(db, owner, date),
    db.all<RawTimelineRow>(eventsSql, eventParams)
  ])
  // 일기 반영 상태는 요청 사용자 기준
  const events = await applyViewerAppliedState(db, owner, rawEvents)
  // 본인 기록 여부(can_modify): 아래 일기 노출 규칙과 화면 버튼에 함께 사용
  await markModifiableEvents(db, scope, events)

  let journal = journalRow
  if (!journal) {
    // 저장된 일기가 없으면: 개인 저장소 drafts/{date}.md 초안이 있을 때 가져오고, 없으면 지금 기준(빈 일기) 유지
    let draftLoaded = false
    let draftTitle = ''
    let draftContent = ''
    let draftWeather = 'sunny'
    let draftMood = 'good'
    let draftTags = ''
    try {
      const storage = await getUserStorage(db, scope.userId)
      if (storage?.draftsFolder) {
        const key = `${storage.draftsFolder}${date}.md`
        const obj = await getS3ObjectText(storage.s3, key)
        if (obj.text && obj.text.trim()) {
          const parsed = parseDraftMarkdown(obj.text)
          draftTitle = parsed.title
          draftContent = parsed.content
          draftWeather = parsed.weather
          draftMood = parsed.mood
          draftTags = parsed.tags
          draftLoaded = true
        }
      }
    } catch {
      // 초안 파일이 없거나(404) 저장소 오류 시 지금 기준 그대로 진행
    }

    journal = {
      date,
      title: draftTitle,
      content: draftContent,
      weather: draftWeather,
      mood: draftMood,
      tags: draftTags,
      isNew: true,
      ...(draftLoaded ? { fromDraft: true } : {})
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
    .filter(ev => isEventVisibleInJournal(ev, journalContent))

  // 장소에 연결된 메시지·카드내역은 그 장소 카드 안에 모아 보여줌 (장소가 일기에 보일 때만)
  const nodeAlias = buildNodeAliasMap(refinedDayLocations)
  const visibleIds = new Set(appliedEvents.map(ev => ev.id))
  for (const ev of appliedEvents as Array<typeof appliedEvents[number] & { journal_node_id?: string | null }>) {
    if (!ev.node_event_id) continue
    const hostId = nodeAlias.get(ev.node_event_id) || ev.node_event_id
    ev.journal_node_id = hostId !== ev.id && visibleIds.has(hostId) ? hostId : null
  }

  await Promise.all([
    attachDeviceMetaToEvents(db, appliedEvents),
    attachPhotosToEvents(db, appliedEvents, scope.userId)
  ])

  return {
    journal,
    events: appliedEvents
  }
})

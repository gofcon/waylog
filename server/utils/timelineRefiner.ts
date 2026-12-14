import type { RefinedTimelineEvent } from '#shared/types/domain'

/**
 * 타임라인 노드 정제 로직:
 * 1. 메타데이터 파싱 (이동 Activity vs 체류 Visit vs 경로점 Path 구분)
 * 2. 동일 시각 및 동일 장소 중복 제거
 * 3. 흡수 필터링 (이동 또는 체류 구간 [startTime, endTime] 내에 찍힌 단순 경로 브레드크럼 자동 흡수)
 * 4. 실제 체류/이동 시간만 계산 (인접 노드 간의 임의 차이로 인한 허위 체류시간 계산 방지)
 */
export interface RawTimelineRow {
  id: string
  journal_date: string
  timestamp: string
  source: string
  category: string
  title: string
  custom_title?: string | null
  description?: string | null
  amount?: number | null
  lat?: number | string | null
  lng?: number | string | null
  metadata_json?: string | null
  is_hidden?: number | null
  is_applied?: number | null
  journal_content?: string | null
  journal_title?: string | null
  user_id?: string | null
  device_id?: string | null
  user_name?: string | null
  user_image?: string | null
  device_name?: string | null
  device_color?: string | null
}

interface ParsedTimelineMeta {
  endTime?: string
  activityType?: string | null
  pathCount?: number
  placeId?: string
  semanticType?: string
  durationMinutes?: number
  distanceMeters?: number
  user?: {
    id?: string
    deviceId?: string
    name?: string
    image?: string
    deviceName?: string
    color?: string
  }
}

export function refineTimelineEvents(rawRows: RawTimelineRow[]): RefinedTimelineEvent[] {
  if (!rawRows || rawRows.length === 0) return []

  // 1. 메타데이터 파싱
  const parsed = rawRows.map((r) => {
    let meta: ParsedTimelineMeta = {}
    if (r.metadata_json) {
      try {
        meta = typeof r.metadata_json === 'string' ? JSON.parse(r.metadata_json) : (r.metadata_json as ParsedTimelineMeta)
      } catch { /* ignore */ }
    }

    const startTime = new Date(r.timestamp).getTime()
    const endTime = meta.endTime ? new Date(meta.endTime).getTime() : null
    const isActivity = Boolean(meta.activityType)
    const isPath = Boolean(meta.pathCount)
    const isVisit = Boolean(meta.placeId || meta.semanticType || (!isActivity && !isPath && r.category === 'location'))

    let durationMinutes: number | null = null
    if (startTime && endTime && endTime > startTime) {
      durationMinutes = Math.round((endTime - startTime) / 60000)
    } else if (typeof meta.durationMinutes === 'number' && meta.durationMinutes > 0) {
      durationMinutes = meta.durationMinutes
    }

    const journalContent = r.journal_content || ''
    const customTitle = r.custom_title ? String(r.custom_title).trim() : null
    const displayTitle = customTitle || r.title

    const evTime = r.timestamp && r.timestamp.includes('T') ? r.timestamp.split('T')[1].substring(0, 5) : ''
    const isApplied = Boolean(r.is_applied === 1)
    const hasId = Boolean(r.id && journalContent.includes(r.id))
    const hasAnyIdInJournal = journalContent.includes('<!-- id:')

    let matchedInJournal = false
    if (isApplied || hasId) {
      // 1. 이미 일기에 반영(is_applied = 1)되었거나 본문에 ID가 포함된 경우 -> 본문 글귀가 지워져도 계속 반영 상태 유지!
      matchedInJournal = true
    } else if (!hasAnyIdInJournal && evTime) {
      // 2. ID 마커가 전혀 없는 수동 작성 일기인 경우에만 [시간(HH:mm) + 고유장소명]이 동시에 본문에 존재할 때 폴백 인정
      const isGenericTitle = ['차량 이동', '도보', '이동', '위치 기록', '정지'].includes(r.title)
      const titleMatches = Boolean(
        !isGenericTitle
        && ((displayTitle && journalContent.includes(displayTitle)) || (r.title && journalContent.includes(r.title)))
      )
      matchedInJournal = titleMatches && journalContent.includes(evTime)
    }

    const isIncludedInJournal = Boolean(
      (r.is_hidden === null || r.is_hidden === 0)
      && matchedInJournal
    )

    return {
      id: r.id,
      journal_date: r.journal_date,
      timestamp: r.timestamp,
      source: r.source,
      category: r.category,
      title: r.title,
      custom_title: customTitle,
      display_title: displayTitle,
      description: r.description,
      amount: r.amount,
      lat: r.lat != null ? Number(r.lat) : null,
      lng: r.lng != null ? Number(r.lng) : null,
      metadata_json: r.metadata_json,
      is_hidden: r.is_hidden || 0,
      is_applied: r.is_applied || 0,
      duration_minutes: durationMinutes,
      is_activity: isActivity,
      activity_type: meta.activityType || null,
      distance_meters: typeof meta.distanceMeters === 'number' ? meta.distanceMeters : null,
      is_visit: isVisit,
      is_path: isPath,
      journal_content: journalContent,
      journal_title: r.journal_title,
      isIncludedInJournal,
      hasJournal: Boolean(journalContent && journalContent.trim().length > 0),
      journalTitle: r.journal_title,
      user_id: r.user_id || meta.user?.id || null,
      device_id: r.device_id || meta.user?.deviceId || null,
      user_name: r.user_name || meta.user?.name || null,
      user_image: r.user_image || meta.user?.image || null,
      device_name: r.device_name || meta.user?.deviceName || null,
      device_color: r.device_color || meta.user?.color || null,
      _startTime: startTime,
      _endTime: endTime
    }
  })

  // 2. 날짜별 그룹화
  const byDate = new Map<string, typeof parsed>()
  for (const item of parsed) {
    const d = item.journal_date || (item.timestamp ? item.timestamp.split('T')[0] : 'unknown')
    if (!byDate.has(d)) byDate.set(d, [])
    byDate.get(d)!.push(item)
  }

  const result: RefinedTimelineEvent[] = []

  for (const [_, dayList] of byDate.entries()) {
    // 일자 내 시간 오름차순 정렬
    dayList.sort((a, b) => a._startTime - b._startTime)

    // 중복 제거: 동일 timestamp + 동일 제목 또는 동일 좌표
    const deduped: typeof dayList = []
    const seen = new Set<string>()
    for (const item of dayList) {
      const latStr = item.lat != null ? item.lat.toFixed(4) : ''
      const lngStr = item.lng != null ? item.lng.toFixed(4) : ''
      const key = `${item.timestamp}_${item.title || ''}_${latStr}_${lngStr}`
      if (!seen.has(key)) {
        seen.add(key)
        deduped.push(item)
      }
    }

    // 3. 흡수 필터링:
    // 다른 활동(Activity)이나 체류(Visit)의 구간 [startTime, endTime] 내에 발생하는
    // 단순 경로 브레드크럼(is_path)은 독립 노드로 분리하지 않고 흡수(제외)
    const dayRefined: RefinedTimelineEvent[] = []
    for (let i = 0; i < deduped.length; i++) {
      const curr = deduped[i]
      if (curr.is_path) {
        const isAbsorbed = deduped.some((other) => {
          if (other.id === curr.id || !other._endTime) return false
          return (other.is_activity || other.is_visit)
            && curr._startTime >= other._startTime
            && curr._startTime < other._endTime
        })
        if (isAbsorbed) continue
      }

      // 내부 연산용 임시 필드 제외하고 결과 추가
      const { _startTime, _endTime, ...rest } = curr
      dayRefined.push(rest)
    }

    result.push(...dayRefined)
  }

  return result
}

import type { RefinedTimelineEvent } from '#shared/types/domain'
import { kstToMs } from '../../shared/utils/date.ts'
import { distanceMeters } from '../../shared/utils/geo.ts'
import { TRACE_ID_PREFIX } from './dataScopeRules.ts'

/**
 * 타임라인 노드 정제 로직:
 * 1. 메타데이터 파싱 (이동 Activity vs 체류 Visit vs 경로점 Path 구분)
 * 2. 동일 시각 및 동일 장소 중복 제거
 * 3. 흡수·노이즈 필터링:
 *    - 이동/체류 구간 [startTime, endTime] 내에 찍힌 단순 경로 브레드크럼(is_path) 자동 흡수
 *    - 실내 GPS 튐(출발~도착 제자리 왕복) 또는 더 상세한 이동/방문 구간을 통째로 덮는 거친 중복 이동(is_activity) 제외
 *    - GPS 드리프트로 50m 이내(동일 장소명은 100m 이내)에서 연속 분할된 동일 장소 방문(is_visit)은 하나로 병합
 *    - 휴대폰 GPS 와 구글 타임라인이 따로 남긴 같은 방문(같은 거리 기준 + 시간 겹침)도 하나로 병합
 * 4. 실제 체류/이동 시간만 계산 (인접 노드 간의 임의 차이로 인한 허위 체류시간 계산 방지)
 */
const CONSECUTIVE_VISIT_MERGE_METERS = 50
const SAME_TITLE_VISIT_MERGE_METERS = 100
const GPS_BOUNCE_ROUNDTRIP_METERS = 200
const SHORT_JITTER_ACTIVITY_METERS = 100

const haversineMeters = distanceMeters

function isValidCoordPair(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return typeof lat === 'number'
    && typeof lng === 'number'
    && !Number.isNaN(lat)
    && !Number.isNaN(lng)
    && (lat !== 0 || lng !== 0)
}

function sameOwner(a: { user_id?: string | null }, b: { user_id?: string | null }): boolean {
  if (!a.user_id && !b.user_id) return true
  return Boolean(a.user_id && b.user_id && a.user_id === b.user_id)
}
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
  is_shared?: number | null
  node_event_id?: string | null
  node_link_source?: string | null
  journal_content?: string | null
  journal_title?: string | null
  user_id?: string | null
  device_id?: string | null
  user_name?: string | null
  user_image?: string | null
  owner_color?: string | null
}

interface ParsedTimelineMeta {
  endTime?: string
  activityType?: string | null
  pathCount?: number
  placeId?: string
  semanticType?: string
  durationMinutes?: number
  distanceMeters?: number
  startLocation?: { lat?: number, lng?: number }
  endLocation?: { lat?: number, lng?: number }
  user?: {
    id?: string
    deviceId?: string
    name?: string
    image?: string
    color?: string
  }
}

interface VisitNode {
  id: string
  source: string
  user_id?: string | null
  custom_title?: string | null
  display_title: string
  lat: number | null
  lng: number | null
  duration_minutes: number | null
  is_visit: boolean
  is_activity: boolean
  is_path: boolean
  isIncludedInJournal: boolean
  merged_node_ids: string[]
  _startTime: number
  _endTime: number | null
}

/** 짧은 쪽 방문의 절반 이상이 겹치는지. 머문 시간이 없는 방문은 상대 구간 안에 있는지 */
function overlapsInTime(a: { start: number, end: number }, b: { start: number, end: number }): boolean {
  const shorter = Math.min(a.end - a.start, b.end - b.start)
  return Math.min(a.end, b.end) - Math.max(a.start, b.start) >= shorter / 2
}

/**
 * 출처가 다른(휴대폰 GPS · 구글 타임라인) 같은 방문을 하나로 합침
 * - 남기는 쪽: 일기에 반영한 것 → 이름을 직접 붙인 것 → 더 오래 머문 것
 * - 빠진 쪽의 ID 는 merged_node_ids 에 남아, 거기 연결된 메시지와 사진도 남은 노드에서 보임
 */
function mergeOverlappingVisits<T extends VisitNode>(nodes: T[]): T[] {
  const groups: { node: T, start: number, end: number, sources: Set<string> }[] = []
  const merged = new Set<T>()
  const rank = (n: T) => (n.isIncludedInJournal ? 2 : 0) + (n.custom_title ? 1 : 0)

  for (const curr of nodes) {
    if (!curr.is_visit || curr.is_activity || curr.is_path || !isValidCoordPair(curr.lat, curr.lng) || !Number.isFinite(curr._startTime)) continue
    const start = curr._startTime
    const end = Math.max(start, curr._endTime || start)
    const group = groups.find(({ node, sources, ...range }) => {
      if (!sameOwner(node, curr) || (sources.size === 1 && sources.has(curr.source))) return false
      if (node.custom_title && curr.custom_title && node.custom_title !== curr.custom_title) return false
      const limit = node.display_title === curr.display_title ? SAME_TITLE_VISIT_MERGE_METERS : CONSECUTIVE_VISIT_MERGE_METERS
      return overlapsInTime(range, { start, end }) && haversineMeters(node.lat!, node.lng!, curr.lat!, curr.lng!) <= limit
    })
    if (!group) {
      groups.push({ node: curr, start, end, sources: new Set([curr.source]) })
      continue
    }

    const prev = group.node
    const isLonger = (curr.duration_minutes || 0) > (prev.duration_minutes || 0)
    const keepCurr = rank(curr) > rank(prev) || (rank(curr) === rank(prev) && isLonger)
    const [kept, dropped] = keepCurr ? [curr, prev] : [prev, curr]
    group.node = kept
    group.start = Math.min(group.start, start)
    group.end = Math.max(group.end, end)
    group.sources.add(curr.source)
    merged.add(dropped)
    kept.merged_node_ids.push(dropped.id, ...dropped.merged_node_ids)
    if (!kept.custom_title && dropped.custom_title) {
      kept.custom_title = dropped.custom_title
      kept.display_title = dropped.display_title
    }
    if (group.end > group.start) {
      kept._endTime = group.end
      kept.duration_minutes = Math.round((group.end - group.start) / 60000)
    }
  }
  return merged.size > 0 ? nodes.filter(n => !merged.has(n)) : nodes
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

    const startTime = kstToMs(r.timestamp)
    const endTime = meta.endTime ? kstToMs(meta.endTime) : null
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
      is_shared: r.is_shared ?? null,
      // 예전에 웹이 추측해서 붙인 연결('auto')은 쓰지 않음
      node_event_id: r.node_link_source === 'auto' ? null : r.node_event_id ?? null,
      node_link_source: r.node_link_source === 'auto' ? null : r.node_link_source ?? null,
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
      owner_color: r.owner_color || meta.user?.color || null,
      /** 이 노드에 병합·중복 제거된 원본 노드 ID (메시지·카드 연결을 표시할 때 사용) */
      merged_node_ids: [] as string[],
      _startTime: startTime,
      _endTime: endTime,
      _startLocation: meta.startLocation && isValidCoordPair(meta.startLocation.lat, meta.startLocation.lng)
        ? { lat: Number(meta.startLocation.lat), lng: Number(meta.startLocation.lng) }
        : null,
      _endLocation: meta.endLocation && isValidCoordPair(meta.endLocation.lat, meta.endLocation.lng)
        ? { lat: Number(meta.endLocation.lat), lng: Number(meta.endLocation.lng) }
        : null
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

    // 앱의 동선은 앱이 이미 정리한 것이라 합치거나 빼지 않음
    const fromTrace = dayList.filter(item => item.id.startsWith(TRACE_ID_PREFIX))

    // 중복 제거: 동일 timestamp + 동일 제목 또는 동일 좌표
    const deduped: typeof dayList = []
    const seen = new Map<string, (typeof dayList)[number]>()
    for (const item of dayList) {
      if (item.id.startsWith(TRACE_ID_PREFIX)) continue
      const latStr = item.lat != null ? item.lat.toFixed(4) : ''
      const lngStr = item.lng != null ? item.lng.toFixed(4) : ''
      const key = `${item.timestamp}_${item.title || ''}_${latStr}_${lngStr}`
      const first = seen.get(key)
      if (!first) {
        seen.set(key, item)
        deduped.push(item)
      } else {
        // 중복으로 빠진 노드에 연결된 기록도 남은 노드에서 보이도록 ID 를 기억
        first.merged_node_ids.push(item.id)
      }
    }

    // 3. 흡수·겹침 필터링 및 인접 동일 장소 병합:
    const nodes = mergeOverlappingVisits(deduped)
    const keptInternal: typeof deduped = []
    for (let i = 0; i < nodes.length; i++) {
      const curr = nodes[i]

      // 3-A. 이동/체류 구간 [startTime, endTime] 내에 찍힌 단순 경로 브레드크럼(is_path) 자동 흡수
      if (curr.is_path) {
        const isAbsorbed = nodes.some((other) => {
          if (other.id === curr.id || !other._endTime || !sameOwner(curr, other)) return false
          return (other.is_activity || other.is_visit)
            && curr._startTime >= other._startTime
            && curr._startTime < other._endTime
        })
        if (isAbsorbed) continue
      }

      // 3-B. 실내 GPS 튐(왕복 노이즈)·초단거리 지터·상세 기록을 통째로 덮는 중복 이동(is_activity) 필터링
      // (정상적인 장소 간 이동은 지도 마커 대신 목록에 수단·시간·거리 정보로 표시)
      if (curr.is_activity && !curr.isIncludedInJournal) {
        // (1) 초단거리 GPS 지터 이동 (< 100m) 제외
        if (curr.distance_meters != null && curr.distance_meters < SHORT_JITTER_ACTIVITY_METERS) {
          continue
        }

        // (2) 출발지~도착지가 200m 이내인 제자리 왕복(실내 GPS 튐 등) 제외
        if (curr._startLocation && curr._endLocation) {
          const roundTripDist = haversineMeters(
            curr._startLocation.lat,
            curr._startLocation.lng,
            curr._endLocation.lat,
            curr._endLocation.lng
          )
          if (roundTripDist <= GPS_BOUNCE_ROUNDTRIP_METERS) {
            continue
          }
        }

        // (3) 동일 사용자의 다른 방문/이동 구간을 통째로 감싸는 거친 중복 이동(예: 장시간 구간 안에 Timeline 상세 기록 존재) 제외
        if (curr._endTime && curr._endTime > curr._startTime) {
          const wrapsMoreDetailedEvents = nodes.some((other) => {
            if (other.id === curr.id || !sameOwner(curr, other)) return false
            if (!other.is_visit && !other.is_activity) return false
            return other._startTime > curr._startTime && other._startTime < curr._endTime!
          })
          if (wrapsMoreDetailedEvents) continue
        }

        // (4) 직전 방문 장소와 완전히 동일한 시각·동일 좌표(10m 이내)인데 거리 정보도 없는 중복 이동 제외
        if (curr.distance_meters == null && isValidCoordPair(curr.lat, curr.lng)) {
          const sameSpotAndTimeVisit = nodes.some((other) => {
            if (other.id === curr.id || !other.is_visit || !sameOwner(curr, other)) return false
            if (!isValidCoordPair(other.lat, other.lng)) return false
            return Math.abs(other._startTime - curr._startTime) <= 60000
              && haversineMeters(curr.lat!, curr.lng!, other.lat!, other.lng!) <= 20
          })
          if (sameSpotAndTimeVisit) continue
        }
      }

      // 3-C. GPS 드리프트로 50m 이내에서 연속 분할된 동일 사용자 방문(is_visit)은 직전 방문에 병합
      if (curr.is_visit && !curr.isIncludedInJournal && isValidCoordPair(curr.lat, curr.lng)) {
        let prevSameOwner: (typeof keptInternal)[number] | null = null
        for (let j = keptInternal.length - 1; j >= 0; j--) {
          if (sameOwner(keptInternal[j], curr)) {
            prevSameOwner = keptInternal[j]
            break
          }
        }
        if (
          prevSameOwner
          && prevSameOwner.is_visit
          && isValidCoordPair(prevSameOwner.lat, prevSameOwner.lng)
          && (!curr.custom_title || !prevSameOwner.custom_title || curr.custom_title === prevSameOwner.custom_title)
        ) {
          const visitDist = haversineMeters(prevSameOwner.lat!, prevSameOwner.lng!, curr.lat!, curr.lng!)
          const sameDisplayTitle = Boolean(prevSameOwner.display_title && prevSameOwner.display_title === curr.display_title)
          const mergeLimit = sameDisplayTitle ? SAME_TITLE_VISIT_MERGE_METERS : CONSECUTIVE_VISIT_MERGE_METERS
          if (visitDist <= mergeLimit) {
            const prevEnd = prevSameOwner._endTime ?? prevSameOwner._startTime
            const currEnd = curr._endTime ?? curr._startTime
            const mergedEnd = Math.max(prevEnd, currEnd)
            if (mergedEnd > prevSameOwner._startTime) {
              prevSameOwner._endTime = mergedEnd
              prevSameOwner.duration_minutes = Math.max(
                prevSameOwner.duration_minutes || 0,
                Math.round((mergedEnd - prevSameOwner._startTime) / 60000)
              )
            } else if (curr.duration_minutes) {
              prevSameOwner.duration_minutes = (prevSameOwner.duration_minutes || 0) + curr.duration_minutes
            }
            prevSameOwner.merged_node_ids.push(curr.id, ...curr.merged_node_ids)
            if (!prevSameOwner.custom_title && curr.custom_title) {
              prevSameOwner.custom_title = curr.custom_title
              prevSameOwner.display_title = curr.display_title
            }
            continue
          }
        }
      }

      keptInternal.push(curr)
    }

    if (fromTrace.length > 0) {
      keptInternal.push(...fromTrace)
      keptInternal.sort((a, b) => a._startTime - b._startTime)
    }

    // 내부 연산용 임시 필드 제외하고 결과 추가
    const dayRefined: RefinedTimelineEvent[] = keptInternal.map(({ _startTime, _endTime, _startLocation, _endLocation, ...rest }) => rest)

    result.push(...dayRefined)
  }

  return result
}

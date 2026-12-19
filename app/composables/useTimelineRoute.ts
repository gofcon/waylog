import type { Ref } from 'vue'
import type { RefinedTimelineEvent, RouteNodeBadgeInfo } from '#shared/types/domain'
import { getNodeColorInfo } from '~/utils/nodeColor'

/**
 * 활동 > 장소: 지도 · 목록이 함께 쓰는 경로 정보
 * - routeIndexMap: 날짜별 방문 순번 · 출발/도착 · 체류 배지, 이동 항목은 수단 아이콘 배지
 * - longStayVisitList: 15분 이상 머문 미반영 방문 (일괄 선택용)
 * - focusedItemId: 지도 ↔ 목록 포커스
 * - selectedIds 를 넘기면 목록을 새로 받을 때마다 장시간 체류 방문을 기본 선택
 */
export function useTimelineRoute(list: Ref<RefinedTimelineEvent[]>, options: { selectedIds?: Ref<string[]> } = {}) {
  const { t } = useI18n()
  const { currentColor } = useActivityTheme()

  const focusedItemId = ref<string | null>(null)

  const longStayVisitList = computed(() => {
    return list.value.filter((item) => {
      const isVisit = !item.is_activity && !item.is_path
      const duration = item.duration_minutes ?? 0
      return isVisit && duration >= 15 && !item.isIncludedInJournal
    })
  })

  const routeIndexMap = computed(() => {
    const map = new Map<string, RouteNodeBadgeInfo>()

    const placeGroups = new Map<string, RefinedTimelineEvent[]>()
    const activities: RefinedTimelineEvent[] = []

    for (const item of list.value) {
      if (item.is_activity) {
        activities.push(item)
        continue
      }
      if (item.is_path) continue
      const lat = typeof item.lat === 'number' ? item.lat : Number(item.lat)
      const lng = typeof item.lng === 'number' ? item.lng : Number(item.lng)
      if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
        const dateKey = item.journal_date || item.timestamp?.split('T')[0] || ''
        if (!placeGroups.has(dateKey)) placeGroups.set(dateKey, [])
        placeGroups.get(dateKey)!.push(item)
      }
    }

    for (const [, group] of placeGroups.entries()) {
      group.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      group.forEach((item, idx) => {
        const isStart = idx === 0
        const isEnd = idx === group.length - 1 && group.length > 1
        const durationMins = item.duration_minutes ?? 0

        const colorInfo = getNodeColorInfo(
          t,
          isStart,
          isEnd,
          durationMins,
          false,
          item.activity_type,
          item.distance_meters,
          currentColor.value,
          item.device_color
        )

        map.set(item.id, {
          index: idx + 1,
          isStart,
          isEnd,
          totalInDay: group.length,
          color: colorInfo.color,
          badgeText: colorInfo.badgeText,
          label: colorInfo.label,
          desc: colorInfo.desc,
          durationMinutes: durationMins,
          isActivity: false,
          shape: colorInfo.shape,
          icon: colorInfo.icon
        })
      })
    }

    // 이동(Activity) 항목은 지도 마커 번호 없이 이동 수단 아이콘·소요시간·거리 배지로만 표시
    for (const item of activities) {
      const durationMins = item.duration_minutes ?? 0
      const colorInfo = getNodeColorInfo(
        t,
        false,
        false,
        durationMins,
        true,
        item.activity_type,
        item.distance_meters,
        currentColor.value,
        item.device_color
      )
      map.set(item.id, {
        index: null,
        isStart: false,
        isEnd: false,
        totalInDay: 0,
        color: colorInfo.color,
        badgeText: colorInfo.badgeText,
        label: colorInfo.label,
        desc: colorInfo.desc,
        durationMinutes: durationMins,
        isActivity: true,
        shape: 'diamond',
        icon: colorInfo.icon
      })
    }
    return map
  })

  const selectLongStayVisits = () => {
    if (options.selectedIds) options.selectedIds.value = longStayVisitList.value.map(item => item.id)
  }

  if (options.selectedIds) {
    watch(list, selectLongStayVisits, { immediate: true })
  }

  const selectItem = (item: RefinedTimelineEvent) => {
    focusedItemId.value = item.id
  }

  // 지도에서 노드를 누르면 목록의 해당 카드로 스크롤
  const handleMapSelect = (itemId: string) => {
    focusedItemId.value = itemId
    nextTick(() => {
      document.getElementById(`activity-card-${itemId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    })
  }

  return { focusedItemId, longStayVisitList, routeIndexMap, selectLongStayVisits, selectItem, handleMapSelect }
}

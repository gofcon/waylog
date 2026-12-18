import dayjs from 'dayjs'
import type { ActivitiesApiResponse, RefinedTimelineEvent } from '#shared/types/domain'
import type { ActivityFeedType } from '~/utils/activityTypes'

/**
 * 활동 화면(장소 · 메시지 · 웹) 목록 조회
 * - 헤더 날짜(구간)를 따르고, ?date=all 이면 전체 기간
 * - 정렬 · 미반영만 · 구성원 필터를 조회 조건으로 함께 보냄
 * - 동기화 완료(useActivitySync) 시 다시 조회
 */
export function useActivityFeed(type: MaybeRefOrGetter<ActivityFeedType>) {
  const route = useRoute()
  const { selectedDate: sharedDate, rangeFrom, isRange } = useSelectedDate()
  const { syncVersion } = useActivitySync()

  const queryType = computed(() => toValue(type))
  const queryToday = computed(() => dayjs().format('YYYY-MM-DD'))
  const showAllDates = ref(route.query.date === 'all')
  const queryDate = computed(() => (showAllDates.value ? '' : sharedDate.value))
  // 구간 조회: 시작일 (date 가 마지막 날)
  const queryFrom = computed(() => (!showAllDates.value && isRange.value ? rangeFrom.value : ''))

  watch([sharedDate, rangeFrom], () => {
    showAllDates.value = false
  })

  const onlyUnreflected = ref(false)
  const sortOrder = ref<'asc' | 'desc'>('asc')
  const selectedUserId = ref('all')

  const { data, pending, refresh } = useLazyFetch<ActivitiesApiResponse>(() => '/api/activities', {
    query: {
      type: queryType,
      date: queryDate,
      from: queryFrom,
      today: queryToday,
      unreflected: onlyUnreflected,
      sort: sortOrder,
      userId: selectedUserId
    },
    watch: [queryType, queryDate, queryFrom, onlyUnreflected, sortOrder, selectedUserId]
  })

  watch(syncVersion, () => {
    refresh()
  })

  const currentList = computed<RefinedTimelineEvent[]>(() => {
    const list = (data.value?.activities || []).slice()
    return list.sort((a, b) => {
      const timeA = new Date(a.timestamp).getTime()
      const timeB = new Date(b.timestamp).getTime()
      return sortOrder.value === 'asc' ? timeA - timeB : timeB - timeA
    })
  })

  const toggleAllDates = () => {
    showAllDates.value = !showAllDates.value
  }

  const toggleSortOrder = () => {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
  }

  return {
    mode: queryType,
    sharedDate,
    queryDate,
    queryFrom,
    showAllDates,
    onlyUnreflected,
    sortOrder,
    selectedUserId,
    data,
    pending,
    refresh,
    currentList,
    toggleAllDates,
    toggleSortOrder
  }
}

export type ActivityFeed = ReturnType<typeof useActivityFeed>

import type { RefinedTimelineEvent } from '#shared/types/domain'

/** 번호(order)는 장소 목록 · 지도와 같음 */
export type DayPlace = RefinedTimelineEvent & { order: number }

/**
 * 그날 방문 장소 목록 (메시지에 연결할 장소 고르기)
 * - 받은 목록은 남겨 두어 다음에 바로 보여 주고, 부를 때마다 새로 받아 맞춤
 */
export function useDayPlaces() {
  const byDate = useState<Record<string, DayPlace[]>>('day-places', () => ({}))

  const load = async (date: string): Promise<DayPlace[]> => {
    const res = await $fetch<{ activities: RefinedTimelineEvent[] }>('/api/activities', {
      query: { type: 'timeline', date, sort: 'asc', lite: true }
    })
    const places = res.activities
      .filter(node => !node.is_activity && !node.is_path)
      .map((node, index) => ({ ...node, order: index + 1 }))
    byDate.value = { ...byDate.value, [date]: places }
    return places
  }

  return { byDate, load }
}

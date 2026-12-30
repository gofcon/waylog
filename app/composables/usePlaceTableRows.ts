/**
 * 장소 목록의 행 상태 — 반경 안 인접 장소 펼침, 체크박스 선택(인접 장소 포함)
 */
import type { LocationCacheItem } from '#shared/types/domain'

export const DEFAULT_RADIUS_METERS = 30

export function usePlaceTableRows(getList: () => LocationCacheItem[] | undefined) {
  const selectedIds = ref<number[]>([])
  const expandedIds = ref<number[]>([])

  const toggle = (list: Ref<number[]>, id: number) => {
    list.value = list.value.includes(id) ? list.value.filter(v => v !== id) : [...list.value, id]
  }

  const parentIds = computed(() => (getList() || []).filter(item => item.children?.length).map(item => item.id))
  const areAllExpanded = computed(() => parentIds.value.length > 0 && parentIds.value.every(id => expandedIds.value.includes(id)))
  const toggleExpandAll = () => {
    expandedIds.value = areAllExpanded.value ? [] : [...parentIds.value]
  }

  /** 화면에 보이는 순서대로 편 목록. parent 가 있으면 그 장소의 인접 장소 */
  const visibleRows = computed(() => (getList() || []).flatMap((item): { item: LocationCacheItem, parent?: LocationCacheItem }[] => [
    { item },
    ...(expandedIds.value.includes(item.id) ? item.children ?? [] : []).map(child => ({ item: child, parent: item }))
  ]))

  const pageIds = computed(() => (getList() || []).flatMap(item => [item.id, ...(item.children ?? []).map(child => child.id)]))
  const isAllSelected = computed(() => pageIds.value.length > 0 && pageIds.value.every(id => selectedIds.value.includes(id)))
  const toggleAllSelection = () => {
    selectedIds.value = isAllSelected.value
      ? selectedIds.value.filter(id => !pageIds.value.includes(id))
      : [...new Set([...selectedIds.value, ...pageIds.value])]
  }

  return {
    selectedIds,
    expandedIds,
    hasParents: computed(() => parentIds.value.length > 0),
    areAllExpanded,
    toggleExpandAll,
    toggleExpand: (id: number) => toggle(expandedIds, id),
    visibleRows,
    isAllSelected,
    toggleAllSelection,
    toggleSelected: (id: number) => toggle(selectedIds, id)
  }
}

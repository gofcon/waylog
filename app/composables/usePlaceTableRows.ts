/**
 * 장소 관리 표의 행 상태 — settings/GeocodingSection 에서 분리
 * - 행별 편집값(표시명·반경), 인접 장소 그룹 펼침, 체크박스 선택(그룹 하위 항목 포함)
 */
import type { LocationCacheItem } from '#shared/types/domain'

export const DEFAULT_RADIUS_METERS = 30

export function usePlaceTableRows(getList: () => LocationCacheItem[] | undefined) {
  const selectedCacheIds = ref<number[]>([])

  const cachedItemMap = new Map<number, LocationCacheItem>()
  const editableCacheRows = ref<Map<number, { editTitle: string, radius: number }>>(new Map())
  const expandedGroupIds = ref<number[]>([])

  const registerEditableItem = (item: LocationCacheItem, force = false) => {
    cachedItemMap.set(item.id, item)
    if (force || !editableCacheRows.value.has(item.id)) {
      editableCacheRows.value.set(item.id, {
        editTitle: item.title || '',
        radius: item.radius ?? DEFAULT_RADIUS_METERS
      })
    }
  }

  const syncEditableFromList = (list?: LocationCacheItem[], force = false) => {
    if (!list) return
    for (const item of list) {
      registerEditableItem(item, force)
      if (item.children && item.children.length > 0) {
        for (const child of item.children) {
          registerEditableItem(child, force)
        }
      }
    }
  }

  watch(() => getList(), (newList) => {
    syncEditableFromList(newList, false)
  }, { immediate: true })

  const isGroupExpanded = (id: number) => expandedGroupIds.value.includes(id)

  const toggleGroupExpand = (id: number) => {
    const idx = expandedGroupIds.value.indexOf(id)
    if (idx > -1) {
      expandedGroupIds.value.splice(idx, 1)
    } else {
      expandedGroupIds.value.push(id)
    }
  }

  const groupedRowIdsOnPage = computed(() => {
    const rows = getList() || []
    return rows.filter(item => item.children && item.children.length > 0).map(item => item.id)
  })

  const hasAnyGroupedRows = computed(() => groupedRowIdsOnPage.value.length > 0)

  const areAllGroupsExpanded = computed(() => {
    if (groupedRowIdsOnPage.value.length === 0) return false
    return groupedRowIdsOnPage.value.every(id => expandedGroupIds.value.includes(id))
  })

  const toggleExpandAllGroups = () => {
    if (areAllGroupsExpanded.value) {
      expandedGroupIds.value = expandedGroupIds.value.filter(id => !groupedRowIdsOnPage.value.includes(id))
    } else {
      expandedGroupIds.value = Array.from(new Set([...expandedGroupIds.value, ...groupedRowIdsOnPage.value]))
    }
  }

  const getRowEditTitle = (id: number, fallback: string) => {
    return editableCacheRows.value.get(id)?.editTitle ?? fallback
  }

  const setRowEditTitle = (id: number, val: string) => {
    const current = editableCacheRows.value.get(id) || { editTitle: '', radius: DEFAULT_RADIUS_METERS }
    current.editTitle = val
    editableCacheRows.value.set(id, current)
  }

  const getRowRadius = (id: number, fallback?: number) => {
    return editableCacheRows.value.get(id)?.radius ?? fallback ?? DEFAULT_RADIUS_METERS
  }

  const setRowRadius = (id: number, val: number) => {
    const current = editableCacheRows.value.get(id) || { editTitle: '', radius: DEFAULT_RADIUS_METERS }
    current.radius = val
    editableCacheRows.value.set(id, current)
  }

  const flattenedPageRows = computed(() => {
    const rows = getList() || []
    const result: LocationCacheItem[] = []
    for (const item of rows) {
      result.push(item)
      if (item.children && item.children.length > 0) {
        result.push(...item.children)
      }
    }
    return result
  })

  const isAllCacheSelected = computed(() => {
    const rows = flattenedPageRows.value
    if (rows.length === 0) return false
    return rows.every(item => selectedCacheIds.value.includes(item.id))
  })

  const toggleAllCacheSelection = () => {
    const rows = flattenedPageRows.value
    if (isAllCacheSelected.value) {
      selectedCacheIds.value = selectedCacheIds.value.filter(
        id => !rows.some(item => item.id === id)
      )
    } else {
      const idsToAdd = rows.map(item => item.id)
      selectedCacheIds.value = Array.from(new Set([...selectedCacheIds.value, ...idsToAdd]))
    }
  }

  const toggleSelectCacheRow = (id: number) => {
    const idx = selectedCacheIds.value.indexOf(id)
    if (idx > -1) {
      selectedCacheIds.value.splice(idx, 1)
    } else {
      selectedCacheIds.value.push(id)
    }
  }

  return {
    selectedCacheIds,
    cachedItemMap,
    editableCacheRows,
    expandedGroupIds,
    registerEditableItem,
    syncEditableFromList,
    isGroupExpanded,
    toggleGroupExpand,
    groupedRowIdsOnPage,
    hasAnyGroupedRows,
    areAllGroupsExpanded,
    toggleExpandAllGroups,
    getRowEditTitle,
    setRowEditTitle,
    getRowRadius,
    setRowRadius,
    flattenedPageRows,
    isAllCacheSelected,
    toggleAllCacheSelection,
    toggleSelectCacheRow
  }
}

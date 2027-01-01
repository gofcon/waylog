import type { MapPlaceGroup } from '#shared/types/domain'
import { MAP_OVERLAY_IDS, parseHiddenGroups, parseMapOverlays, type MapOverlayId, type OverlayId } from '~/utils/mapOverlays'
import { DEFAULT_MAP_BASE, parseMapBase, type MapBaseId } from '~/utils/mapLayers'

const STORAGE_KEY = 'gdiary:map-base'
const OVERLAY_STORAGE_KEY = 'gdiary:map-overlays'
const HIDDEN_GROUPS_STORAGE_KEY = 'gdiary:map-hidden-groups'
/** 장소 그룹은 이 시간이 지나면 다음 지도에서 다시 받음 */
const PLACE_GROUPS_TTL_MS = 60_000
/** 한 번도 성공하지 못하고 이만큼 실패하면 키를 쓸 수 없다고 봄 */
const MAX_KEY_FAILURES = 4

let configRequest: Promise<void> | null = null
let placeGroupsRequest: Promise<void> | null = null
let placeGroupsLoadedAt = 0
let vworldSucceeded = false
let vworldFailures = 0

/** 이름을 바꾸기 전의 키에 저장된 선택도 읽음 */
const readItem = (key: string) => localStorage.getItem(key) ?? localStorage.getItem(key.replace('gdiary:', 'waylog:'))

const readStored = (): MapBaseId => {
  try {
    return parseMapBase(readItem(STORAGE_KEY))
  } catch {
    return DEFAULT_MAP_BASE
  }
}

const readStoredOverlays = (): MapOverlayId[] => {
  try {
    return parseMapOverlays(readItem(OVERLAY_STORAGE_KEY))
  } catch {
    return parseMapOverlays(null)
  }
}

const readHiddenGroups = (): string[] => {
  try {
    return parseHiddenGroups(readItem(HIDDEN_GROUPS_STORAGE_KEY))
  } catch {
    return []
  }
}

/**
 * 지도 배경·겹쳐 보기 선택 (모든 지도가 공유, 브라우저에 저장)
 * - VWorld 키가 없거나 쓸 수 없으면 저장된 선택은 그대로 두고 OSM 을 보여 줌
 */
export function useMapBase() {
  const selected = useState<MapBaseId>('gdiary:map-base', readStored)
  const overlays = useState<MapOverlayId[]>('gdiary:map-overlays', readStoredOverlays)
  const hiddenGroups = useState<string[]>('gdiary:map-hidden-groups', readHiddenGroups)
  const placeGroups = useState<MapPlaceGroup[]>('gdiary:map-place-groups', () => [])
  const vworldKey = useState<string>('gdiary:vworld-key', () => '')
  const vworldBroken = useState<boolean>('gdiary:vworld-broken', () => false)

  const vworldEnabled = computed(() => Boolean(vworldKey.value) && !vworldBroken.value)
  const activeBase = computed<MapBaseId>(() => (vworldEnabled.value ? selected.value : DEFAULT_MAP_BASE))

  const loadConfig = (): Promise<void> => {
    configRequest ||= $fetch<{ vworldKey: string }>('/api/map/config')
      .then((res) => {
        vworldKey.value = res.vworldKey
      })
      .catch(() => {
        // 지도는 OSM 으로 계속 쓰고, 다음 지도에서 다시 시도
        configRequest = null
      })
    return configRequest
  }

  const selectBase = (id: MapBaseId) => {
    selected.value = id
    try {
      localStorage.setItem(STORAGE_KEY, id)
    } catch { /* 저장이 막힌 브라우저: 이번 방문에만 적용 */ }
  }

  /** 장소 그룹을 받음. 실패하면 그룹 없이 쓰고 다음 지도에서 다시 시도 */
  const loadPlaceGroups = (): Promise<void> => {
    if (placeGroupsRequest && Date.now() - placeGroupsLoadedAt < PLACE_GROUPS_TTL_MS) return placeGroupsRequest
    placeGroupsLoadedAt = Date.now()
    placeGroupsRequest = $fetch<{ groups: MapPlaceGroup[] }>('/api/map/places')
      .then((res) => {
        placeGroups.value = res.groups
      })
      .catch(() => {
        placeGroupsRequest = null
      })
    return placeGroupsRequest
  }

  /** 그룹을 가져오거나 지운 뒤 다음 지도에서 새로 받게 함 */
  const invalidatePlaceGroups = () => {
    placeGroupsRequest = null
  }

  const isOverlayOn = (id: OverlayId) =>
    id.startsWith('group:') ? !hiddenGroups.value.includes(id.slice(6)) : overlays.value.includes(id as MapOverlayId)

  const setGroupShown = (name: string, shown: boolean) => {
    hiddenGroups.value = shown ? hiddenGroups.value.filter(item => item !== name) : [...hiddenGroups.value, name]
    try {
      localStorage.setItem(HIDDEN_GROUPS_STORAGE_KEY, JSON.stringify(hiddenGroups.value))
    } catch { /* 저장이 막힌 브라우저: 이번 방문에만 적용 */ }
  }

  const setOverlay = (overlayId: OverlayId, shown: boolean) => {
    if (isOverlayOn(overlayId) === shown) return
    const id = MAP_OVERLAY_IDS.find(item => item === overlayId)
    if (!id) {
      setGroupShown(overlayId.slice(6), shown)
      return
    }
    overlays.value = shown ? [...overlays.value, id] : overlays.value.filter(item => item !== id)
    try {
      localStorage.setItem(OVERLAY_STORAGE_KEY, overlays.value.join(','))
    } catch { /* 저장이 막힌 브라우저: 이번 방문에만 적용 */ }
  }

  const reportVworldSuccess = () => {
    vworldSucceeded = true
  }

  /** 타일이 있어야 할 곳에서 실패했을 때. 키를 쓸 수 없다고 처음 판단한 순간에만 true */
  const reportVworldFailure = (): boolean => {
    if (vworldSucceeded || vworldBroken.value || ++vworldFailures < MAX_KEY_FAILURES) return false
    vworldBroken.value = true
    return true
  }

  return {
    selected,
    overlays,
    hiddenGroups,
    placeGroups,
    vworldKey,
    vworldEnabled,
    activeBase,
    loadConfig,
    loadPlaceGroups,
    invalidatePlaceGroups,
    selectBase,
    isOverlayOn,
    setOverlay,
    reportVworldSuccess,
    reportVworldFailure
  }
}

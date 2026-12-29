import { parseMapOverlays, type MapOverlayId } from '~/utils/mapOverlays'
import { DEFAULT_MAP_BASE, parseMapBase, type MapBaseId } from '~/utils/mapLayers'

const STORAGE_KEY = 'waylog:map-base'
const OVERLAY_STORAGE_KEY = 'waylog:map-overlays'
/** 한 번도 성공하지 못하고 이만큼 실패하면 키를 쓸 수 없다고 봄 */
const MAX_KEY_FAILURES = 4

let configRequest: Promise<void> | null = null
let vworldSucceeded = false
let vworldFailures = 0

const readStored = (): MapBaseId => {
  try {
    return parseMapBase(localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_MAP_BASE
  }
}

const readStoredOverlays = (): MapOverlayId[] => {
  try {
    return parseMapOverlays(localStorage.getItem(OVERLAY_STORAGE_KEY))
  } catch {
    return parseMapOverlays(null)
  }
}

/**
 * 지도 배경·겹쳐 보기 선택 (모든 지도가 공유, 브라우저에 저장)
 * - VWorld 키가 없거나 쓸 수 없으면 저장된 선택은 그대로 두고 OSM 을 보여 줌
 */
export function useMapBase() {
  const selected = useState<MapBaseId>('waylog:map-base', readStored)
  const overlays = useState<MapOverlayId[]>('waylog:map-overlays', readStoredOverlays)
  const vworldKey = useState<string>('waylog:vworld-key', () => '')
  const vworldBroken = useState<boolean>('waylog:vworld-broken', () => false)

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

  const setOverlay = (id: MapOverlayId, shown: boolean) => {
    if (overlays.value.includes(id) === shown) return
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

  return { selected, overlays, vworldKey, vworldEnabled, activeBase, loadConfig, selectBase, setOverlay, reportVworldSuccess, reportVworldFailure }
}

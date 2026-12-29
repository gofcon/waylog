import { distanceKm } from '#shared/utils/geo'
import {
  DEFAULT_MAP_BASE,
  MAP_BASE_IDS,
  MAP_MAX_ZOOM,
  TRANSPARENT_TILE,
  VWORLD_BASE_LAYERS,
  isVworldTileUrl,
  osmTileUrl,
  usesVworldTile,
  vworldTileUrl,
  type MapBaseId,
  type TileCoords,
  type VworldLayer
} from '~/utils/mapLayers'
import type * as LType from 'leaflet'

export const DEFAULT_MAP_CENTER: LType.LatLngTuple = [37.5665, 126.9780]

export function escapeMapHtml(str?: string | null): string {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

/** 두 위경도 좌표 간 거리 (km) — shared/utils/geo.ts */
export const calcDistanceKm = distanceKm

export function useLeafletMap(defaultZoom = 12) {
  const mapContainerRef = ref<HTMLDivElement | null>(null)
  let leafletModule: typeof import('leaflet') | null = null
  let mapInstance: LType.Map | null = null
  let resizeObserver: ResizeObserver | null = null
  // 컴포넌트가 사라진 뒤에는 지도를 만들지 않음
  // (모바일 첫 진입 시 layout 이 desktop → mobile 로 바뀌며 페이지가 한 번 다시 그려짐)
  let disposed = false

  const { t, locale } = useI18n()
  const notify = useNotify()
  const mapBase = useMapBase()
  let baseLayers: Partial<Record<MapBaseId, LType.Layer>> = {}
  let shownBase: MapBaseId | null = null
  let layersControl: LType.Control.Layers | null = null

  const osmAttribution = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  const vworldAttribution = () => `<a href="https://www.vworld.kr" target="_blank" rel="noopener">${escapeMapHtml(t('map.vworldAttribution'))}</a>`

  const createOsmLayer = (L: typeof import('leaflet')) => {
    const layer = L.tileLayer('', { maxZoom: MAP_MAX_ZOOM, attribution: osmAttribution })
    layer.getTileUrl = coords => osmTileUrl(coords as TileCoords)
    return layer
  }

  /** VWorld 가 없는 칸(먼 확대 · 해외 · 실패)은 그 칸만 OSM 으로 채움. 겹치는 Hybrid 는 비워 둠 */
  const createVworldLayer = (L: typeof import('leaflet'), name: VworldLayer, zIndex: number) => {
    const isOverlay = name === 'Hybrid'
    const layer = L.tileLayer('', {
      maxZoom: MAP_MAX_ZOOM,
      zIndex,
      attribution: isOverlay ? '' : `${vworldAttribution()} · ${osmAttribution}`
    })
    layer.getTileUrl = (coords) => {
      const tile = coords as TileCoords
      if (usesVworldTile(tile)) return vworldTileUrl(mapBase.vworldKey.value, name, tile)
      return isOverlay ? TRANSPARENT_TILE : osmTileUrl(tile)
    }
    if (isOverlay) return layer

    const replaced = new WeakSet<HTMLElement>()
    layer.on('tileerror', (e) => {
      if (!isVworldTileUrl(e.tile.src)) return
      replaced.add(e.tile)
      e.tile.src = osmTileUrl(e.coords as unknown as TileCoords)
    })
    layer.on('tileload', (e) => {
      if (isVworldTileUrl(e.tile.src)) {
        mapBase.reportVworldSuccess()
        return
      }
      // OSM 은 받아지는데 VWorld 만 실패한 경우 (인터넷 끊김과 구분). 먼 확대·아주 가까운 확대는 원래 빈 곳이 있어 제외
      const z = e.coords.z
      if (replaced.has(e.tile) && z >= 9 && z <= 16 && mapBase.reportVworldFailure()) {
        notify.warning(t('map.vworldUnavailableTitle'), t('map.vworldUnavailableDescription'))
      }
    })
    return layer
  }

  const getBaseLayer = (L: typeof import('leaflet'), id: MapBaseId): LType.Layer => {
    return baseLayers[id] ||= id === 'osm'
      ? createOsmLayer(L)
      : L.layerGroup(VWORLD_BASE_LAYERS[id].map((name, i) => createVworldLayer(L, name, i + 1)))
  }

  /** 배경 타일만 바꿈 (경로 · 핀 · 중심 · 확대 단계는 그대로) */
  const showBase = (id: MapBaseId) => {
    if (!mapInstance || !leafletModule || shownBase === id) return
    const previous = shownBase ? baseLayers[shownBase] : null
    shownBase = id
    const next = getBaseLayer(leafletModule, id)
    if (!mapInstance.hasLayer(next)) next.addTo(mapInstance)
    if (previous && mapInstance.hasLayer(previous)) previous.remove()
  }

  /** 배경 선택 버튼. 고를 것이 OSM 뿐이면 숨김 */
  const renderLayersControl = () => {
    layersControl?.remove()
    layersControl = null
    if (!mapInstance || !leafletModule || !mapBase.vworldEnabled.value) return
    const L = leafletModule
    const items = Object.fromEntries(MAP_BASE_IDS.map(id => [t(`map.base.${id}`), getBaseLayer(L, id)]))
    layersControl = L.control.layers(items, undefined, { position: 'topright', autoZIndex: false }).addTo(mapInstance)
    const toggle = layersControl.getContainer()?.querySelector('.leaflet-control-layers-toggle')
    toggle?.setAttribute('title', t('map.baseLabel'))
    toggle?.setAttribute('aria-label', t('map.baseLabel'))
  }

  const setupBase = async () => {
    // 저장된 선택이 VWorld 면 키를 받은 뒤 붙여 OSM 을 먼저 받는 낭비를 줄임
    if (mapBase.selected.value === DEFAULT_MAP_BASE) showBase(DEFAULT_MAP_BASE)
    await mapBase.loadConfig()
    if (disposed || !mapInstance) return
    showBase(mapBase.activeBase.value)
    renderLayersControl()
  }

  watch(mapBase.activeBase, id => showBase(id))
  watch(mapBase.vworldEnabled, () => renderLayersControl())
  watch(locale, () => {
    if (!mapInstance) return
    // 출처 문구도 언어를 따르도록 배경을 새로 만듦
    if (shownBase) baseLayers[shownBase]?.remove()
    baseLayers = {}
    shownBase = null
    showBase(mapBase.activeBase.value)
    renderLayersControl()
  })

  const ensureMap = async (): Promise<{ L: typeof import('leaflet'), map: LType.Map } | null> => {
    if (typeof window === 'undefined' || disposed || !mapContainerRef.value) return null

    if (!leafletModule) {
      leafletModule = (await import('leaflet')).default
    }

    // leaflet 을 불러오는 동안 컴포넌트가 사라졌거나 지도 영역이 없어졌으면 중단
    const container = mapContainerRef.value
    if (disposed || !container || !container.isConnected) return null

    if (!mapInstance) {
      mapInstance = leafletModule.map(container, {
        zoomControl: true,
        maxZoom: MAP_MAX_ZOOM
      }).setView(DEFAULT_MAP_CENTER, defaultZoom)
      mapInstance.attributionControl.setPrefix(false)

      // 사용자가 버튼으로 고른 경우만 저장 (코드가 바꾼 배경은 shownBase 와 같아 건너뜀)
      mapInstance.on('baselayerchange', (e) => {
        const id = MAP_BASE_IDS.find(key => baseLayers[key] === e.layer)
        if (!id || id === shownBase) return
        shownBase = id
        mapBase.selectBase(id)
      })
      void setupBase()

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          mapInstance?.invalidateSize({ animate: false })
        })
        resizeObserver.observe(container)
      }
    }

    return { L: leafletModule, map: mapInstance }
  }

  const getMap = () => mapInstance
  const getLeaflet = () => leafletModule

  const fitPoints = (latLngs: LType.LatLngTuple[], padding: [number, number] = [30, 30], maxZoom = 15) => {
    if (!mapInstance || !leafletModule || latLngs.length === 0) return
    mapInstance.invalidateSize({ animate: false })
    const bounds = leafletModule.latLngBounds(latLngs)
    mapInstance.fitBounds(bounds, { padding, maxZoom })
  }

  const destroyMap = () => {
    if (resizeObserver) {
      resizeObserver.disconnect()
      resizeObserver = null
    }
    if (mapInstance) {
      mapInstance.remove()
      mapInstance = null
      layersControl = null
      baseLayers = {}
      shownBase = null
    }
  }

  onBeforeUnmount(() => {
    disposed = true
    destroyMap()
  })

  return {
    mapContainerRef,
    ensureMap,
    getMap,
    getLeaflet,
    fitPoints,
    destroyMap
  }
}

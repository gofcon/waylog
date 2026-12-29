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
import {
  MAP_OVERLAY_IDS,
  WMS_OVERLAYS,
  placesNearRoutes,
  usesWmsTile,
  vworldWmsTileUrl,
  type Attraction,
  type LatLngPair,
  type NearbyPlace,
  type OverlayId,
  type WmsOverlayId
} from '~/utils/mapOverlays'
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

/** 한 화면에 종류(관광지·묶음)마다 표시하는 장소 수 (유명한 순. 확대하면 나머지도 나옴) */
const MAX_VISIBLE_PLACES = 30
/** 이만큼 확대하면 관광지 이름도 항상 표시 */
const ATTRACTION_LABEL_ZOOM = 14
/** 더 유명한 곳과 이 픽셀 안에서 겹치면 아이콘 또는 이름을 숨김 (확대하면 나옴) */
const ATTRACTION_ICON_GAP = 24
const ATTRACTION_LABEL_GAP = { x: 96, y: 34 }

interface LeafletMapOptions {
  /** 지도에 그린 경로들 (방문 순서대로). 넘기면 등산로·국립공원·주위 관광지·장소 묶음을 겹쳐 볼 수 있음 */
  routes?: () => LatLngPair[][]
}

export function useLeafletMap(defaultZoom = 12, options: LeafletMapOptions = {}) {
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
  let overlayLayers: Partial<Record<OverlayId, LType.Layer>> = {}
  let nearbyPlaces: NearbyPlace[] = []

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
      attribution: isOverlay ? '' : vworldAttribution()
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
      : L.layerGroup(VWORLD_BASE_LAYERS[id].map((name, i) => createVworldLayer(L, name, i + 1)), { attribution: osmAttribution })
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

  const createWmsLayer = (L: typeof import('leaflet'), id: WmsOverlayId) => {
    const { layers, minZoom, opacity, zIndex } = WMS_OVERLAYS[id]
    const layer = L.tileLayer('', {
      minZoom,
      maxZoom: MAP_MAX_ZOOM,
      opacity,
      zIndex,
      errorTileUrl: TRANSPARENT_TILE,
      attribution: vworldAttribution()
    })
    layer.getTileUrl = (coords) => {
      const tile = coords as TileCoords
      return usesWmsTile(id, tile) ? vworldWmsTileUrl(mapBase.vworldKey.value, layers, tile) : TRANSPARENT_TILE
    }
    return layer
  }

  const isPlaceOverlay = (id: OverlayId) => id === 'attractions' || id.startsWith('group:')

  /** 지금 화면에 들어오는 경로 주위 장소를 유명한 순으로 그림 */
  const renderPlaces = () => {
    if (!mapInstance || !leafletModule || !options.routes) return
    const L = leafletModule
    const bounds = mapInstance.getBounds()
    const labelZoom = mapInstance.getZoom() >= ATTRACTION_LABEL_ZOOM
    const placed: { point: LType.Point, labelled: boolean }[] = []
    const counts = new Map<OverlayId, number>()
    for (const [id, layer] of Object.entries(overlayLayers)) {
      if (isPlaceOverlay(id as OverlayId)) (layer as LType.LayerGroup).clearLayers()
    }
    for (const { overlay, name, nameEn, lat, lng, rank, icon } of nearbyPlaces) {
      const group = overlayLayers[overlay] as LType.LayerGroup | undefined
      const count = counts.get(overlay) ?? 0
      if (!group || !mapInstance.hasLayer(group) || count >= MAX_VISIBLE_PLACES) continue
      if (!bounds.contains([lat, lng])) continue
      const point = mapInstance.latLngToContainerPoint([lat, lng])
      if (placed.some(other => other.point.distanceTo(point) < ATTRACTION_ICON_GAP)) continue
      const showLabel = labelZoom && !placed.some(other => other.labelled
        && Math.abs(other.point.x - point.x) < ATTRACTION_LABEL_GAP.x
        && Math.abs(other.point.y - point.y) < ATTRACTION_LABEL_GAP.y)
      placed.push({ point, labelled: showLabel })
      counts.set(overlay, count + 1)
      const label = escapeMapHtml(locale.value === 'ko' ? name : nameEn || name)
      L.marker([lat, lng], {
        pane: 'attractions',
        zIndexOffset: rank,
        alt: label,
        // 포커스·클릭이 지도를 움직이거나 지도 클릭(위치 옮기기)으로 처리되지 않게 함
        autoPanOnFocus: false,
        icon: L.divIcon({ className: 'map-attraction', html: icon, iconSize: [22, 22], iconAnchor: [11, 11] })
      })
        .bindTooltip(label, { direction: 'bottom', offset: [0, 10], permanent: showLabel, className: 'map-attraction-label' })
        .on('click', e => L.DomEvent.stopPropagation(e))
        .addTo(group)
    }
  }

  const updateNearbyPlaces = async () => {
    if (!options.routes) return
    const list = mapBase.isOverlayOn('attractions') ? (await import('~/assets/data/attractions.json')).default : []
    if (disposed) return
    const groups = mapBase.placeGroups.value.filter(({ name }) => mapBase.isOverlayOn(`group:${name}`))
    nearbyPlaces = placesNearRoutes(list as unknown as Attraction[], groups, options.routes())
    renderPlaces()
  }

  const getOverlayLayer = (L: typeof import('leaflet'), id: OverlayId): LType.Layer =>
    overlayLayers[id] ||= isPlaceOverlay(id) ? L.layerGroup() : createWmsLayer(L, id as WmsOverlayId)

  /** VWorld 를 못 쓰면 관광지와 장소 묶음만 고를 수 있음 */
  const availableOverlays = (): OverlayId[] => {
    if (!options.routes) return []
    const groups = mapBase.placeGroups.value.map(({ name }): OverlayId => `group:${name}`)
    return [...(mapBase.vworldEnabled.value ? MAP_OVERLAY_IDS : ['attractions'] as const), ...groups]
  }

  const syncOverlays = () => {
    if (!mapInstance || !leafletModule || !options.routes) return
    const available = availableOverlays()
    for (const id of new Set([...available, ...Object.keys(overlayLayers) as OverlayId[]])) {
      const shown = available.includes(id) && mapBase.isOverlayOn(id)
      const layer = shown ? getOverlayLayer(leafletModule, id) : overlayLayers[id]
      if (!layer || mapInstance.hasLayer(layer) === shown) continue
      if (shown) layer.addTo(mapInstance)
      else layer.remove()
    }
    void updateNearbyPlaces()
  }

  /** 배경·겹쳐 보기 선택 버튼. 고를 것이 없으면 숨김 */
  const renderLayersControl = () => {
    layersControl?.remove()
    layersControl = null
    const overlayIds = availableOverlays()
    if (!mapInstance || !leafletModule || (!mapBase.vworldEnabled.value && !overlayIds.length)) return
    const L = leafletModule
    const items = mapBase.vworldEnabled.value
      ? Object.fromEntries(MAP_BASE_IDS.map(id => [t(`map.base.${id}`), getBaseLayer(L, id)]))
      : undefined
    layersControl = L.control.layers(items, undefined, { position: 'topright', autoZIndex: false })
    for (const id of overlayIds) {
      layersControl.addOverlay(getOverlayLayer(L, id), id.startsWith('group:') ? escapeMapHtml(id.slice(6)) : t(`map.overlay.${id}`))
    }
    layersControl.addTo(mapInstance)
    const toggle = layersControl.getContainer()?.querySelector('.leaflet-control-layers-toggle')
    toggle?.setAttribute('title', t('map.baseLabel'))
    toggle?.setAttribute('aria-label', t('map.baseLabel'))
  }

  const setupBase = async () => {
    // 저장된 선택이 VWorld 면 키를 받은 뒤 붙여 OSM 을 먼저 받는 낭비를 줄임
    if (mapBase.selected.value === DEFAULT_MAP_BASE) showBase(DEFAULT_MAP_BASE)
    if (options.routes) void mapBase.loadPlaceGroups()
    await mapBase.loadConfig()
    if (disposed || !mapInstance) return
    showBase(mapBase.activeBase.value)
    syncOverlays()
    renderLayersControl()
  }

  watch(mapBase.activeBase, id => showBase(id))
  watch(mapBase.vworldEnabled, () => {
    layersControl?.remove()
    layersControl = null
    syncOverlays()
    renderLayersControl()
  })
  watch([mapBase.overlays, mapBase.hiddenGroups], () => syncOverlays())
  watch(mapBase.placeGroups, () => {
    if (!options.routes) return
    layersControl?.remove()
    layersControl = null
    syncOverlays()
    renderLayersControl()
  })
  // 경로는 이 함수보다 나중에 선언된 값을 읽을 수 있어 mounted 뒤부터 지켜봄
  onMounted(() => {
    if (options.routes) watch(options.routes, () => void updateNearbyPlaces())
  })
  watch(locale, () => {
    if (!mapInstance) return
    layersControl?.remove()
    layersControl = null
    // 출처 문구도 언어를 따르도록 배경을 새로 만듦
    if (shownBase) baseLayers[shownBase]?.remove()
    baseLayers = {}
    shownBase = null
    for (const layer of Object.values(overlayLayers)) layer?.remove()
    overlayLayers = {}
    showBase(mapBase.activeBase.value)
    syncOverlays()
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
      if (options.routes) {
        // 경로선(400) 위, 방문 핀(600) 아래
        mapInstance.createPane('attractions').style.zIndex = '450'
        mapInstance.on('overlayadd overlayremove', (e) => {
          const { type, layer } = e as LType.LayersControlEvent
          const id = (Object.keys(overlayLayers) as OverlayId[]).find(key => overlayLayers[key] === layer)
          if (id) mapBase.setOverlay(id, type === 'overlayadd')
        })
        mapInstance.on('moveend', renderPlaces)
      }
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
      // 지도를 치우며 나는 overlayremove 가 선택으로 저장되지 않게 먼저 뗌
      layersControl?.remove()
      mapInstance.remove()
      mapInstance = null
      layersControl = null
      baseLayers = {}
      overlayLayers = {}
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

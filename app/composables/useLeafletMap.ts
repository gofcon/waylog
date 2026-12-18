import { distanceKm } from '#shared/utils/geo'
import type * as LType from 'leaflet'

export const DEFAULT_MAP_CENTER: LType.LatLngTuple = [37.5665, 126.9780]
export const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'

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
        attributionControl: false
      }).setView(DEFAULT_MAP_CENTER, defaultZoom)

      leafletModule.tileLayer(OSM_TILE_URL, {
        maxZoom: 19
      }).addTo(mapInstance)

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

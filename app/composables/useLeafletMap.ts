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

/** 두 위경도 좌표 간 거리 계산 (Haversine, km 단위) */
export function calcDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (x: number) => (x * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a
    = Math.sin(dLat / 2) * Math.sin(dLat / 2)
      + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2))
      * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

export function useLeafletMap(defaultZoom = 12) {
  const mapContainerRef = ref<HTMLDivElement | null>(null)
  let leafletModule: typeof import('leaflet') | null = null
  let mapInstance: LType.Map | null = null
  let resizeObserver: ResizeObserver | null = null

  const ensureMap = async (): Promise<{ L: typeof import('leaflet'), map: LType.Map } | null> => {
    if (typeof window === 'undefined' || !mapContainerRef.value) return null

    if (!leafletModule) {
      leafletModule = (await import('leaflet')).default
    }

    if (!mapInstance) {
      mapInstance = leafletModule.map(mapContainerRef.value, {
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
        resizeObserver.observe(mapContainerRef.value)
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

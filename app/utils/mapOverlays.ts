import { distanceMeters } from '../../shared/utils/geo.ts'
import { usesVworldTile, type TileCoords } from './mapLayers.ts'

/**
 * 지도에 겹쳐 보는 정보 — app/composables/useLeafletMap.ts 가 경로를 보여 주는 지도에 붙임
 * - 등산로·국립공원: VWorld WMS 타일 (화면에 보이는 칸만 요청)
 * - 관광지: 앱에 든 목록에서 브라우저가 고름. 경로 좌표는 밖으로 보내지 않음
 */
export const MAP_OVERLAY_IDS = ['trails', 'parks', 'attractions'] as const
export type MapOverlayId = typeof MAP_OVERLAY_IDS[number]
export type WmsOverlayId = Exclude<MapOverlayId, 'attractions'>

interface WmsOverlay {
  layers: string
  /** 이보다 멀리 보면 선이 뭉쳐 지도를 가리므로 받지 않음 */
  minZoom: number
  opacity: number
  zIndex: number
}

export const WMS_OVERLAYS: Record<WmsOverlayId, WmsOverlay> = {
  parks: { layers: 'lt_c_wgisnpgug', minZoom: 7, opacity: 0.25, zIndex: 11 },
  trails: { layers: 'lt_l_frstclimb', minZoom: 12, opacity: 0.8, zIndex: 12 }
}

const WEB_MERCATOR_HALF = 20037508.342789244

export function vworldWmsTileUrl(key: string, layers: string, { x, y, z }: TileCoords): string {
  const size = (2 * WEB_MERCATOR_HALF) / 2 ** z
  const west = x * size - WEB_MERCATOR_HALF
  const north = WEB_MERCATOR_HALF - y * size
  const params = new URLSearchParams({
    SERVICE: 'WMS',
    REQUEST: 'GetMap',
    VERSION: '1.3.0',
    LAYERS: layers,
    STYLES: layers,
    CRS: 'EPSG:3857',
    BBOX: [west, north - size, west + size, north].join(','),
    WIDTH: '256',
    HEIGHT: '256',
    FORMAT: 'image/png',
    TRANSPARENT: 'true',
    KEY: key
  })
  return `https://api.vworld.kr/req/wms?${params}`
}

export const usesWmsTile = (id: WmsOverlayId, coords: TileCoords) =>
  coords.z >= WMS_OVERLAYS[id].minZoom && usesVworldTile(coords)

/** 저장된 선택 해석. 저장한 적이 없으면 모두 켬 */
export function parseMapOverlays(value: string | null): MapOverlayId[] {
  if (value === null) return [...MAP_OVERLAY_IDS]
  const saved = value.split(',')
  return MAP_OVERLAY_IDS.filter(id => saved.includes(id))
}

export const ATTRACTION_ICONS = {
  beach: '🏖️',
  temple: '🪷',
  fun: '🎡',
  heritage: '🏯',
  museum: '🏛️',
  market: '🛍️',
  park: '🌳',
  nature: '⛰️',
  landmark: '📸'
} as const
export type AttractionKind = keyof typeof ATTRACTION_ICONS

/** [이름, 영문 이름, 위도, 경도, 유명한 정도, 종류] — 유명한 순. scripts/build-attractions.mjs 가 만듦 */
export type Attraction = [name: string, nameEn: string, lat: number, lng: number, rank: number, kind: AttractionKind]
export type LatLngPair = [lat: number, lng: number]

/** 경로에서 이 거리 안에 있으면 "주위" */
export const NEAR_ROUTE_METERS = 5000
/** 이보다 긴 구간은 실제 길이 직선과 크게 다르므로 양 끝만 봄 */
const MAX_LEG_METERS = 30000

/** 점에서 경로(방문 순서대로 이은 선)까지 거리 (미터) */
export function distanceToRoute(lat: number, lng: number, route: LatLngPair[]): number {
  let best = Infinity
  const kx = 111320 * Math.cos((lat * Math.PI) / 180)
  const ky = 110574
  route.forEach(([aLat, aLng], i) => {
    best = Math.min(best, distanceMeters(lat, lng, aLat, aLng))
    const next = route[i + 1]
    if (!next) return
    const ax = (aLng - lng) * kx
    const ay = (aLat - lat) * ky
    const dx = (next[1] - aLng) * kx
    const dy = (next[0] - aLat) * ky
    const length = dx * dx + dy * dy
    if (!length || length > MAX_LEG_METERS ** 2) return
    const along = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length))
    best = Math.min(best, Math.hypot(ax + along * dx, ay + along * dy))
  })
  return best
}

/** 경로들 주위의 관광지. 경로가 없으면 비움 */
export function attractionsNearRoutes(list: Attraction[], routes: LatLngPair[][]): Attraction[] {
  return list.filter(([, , lat, lng]) => routes.some(route => distanceToRoute(lat, lng, route) <= NEAR_ROUTE_METERS))
}

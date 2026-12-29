import { distanceMeters } from '../../shared/utils/geo.ts'
import type { MapPlaceGroup } from '../../shared/types/domain.ts'
import { usesVworldTile, type TileCoords } from './mapLayers.ts'

/**
 * 지도에 겹쳐 보는 정보 — app/composables/useLeafletMap.ts 가 경로를 보여 주는 지도에 붙임
 * - 등산로·국립공원: VWorld WMS 타일 (화면에 보이는 칸만 요청)
 * - 관광지·장소 묶음: 받아 둔 목록에서 브라우저가 고름. 경로 좌표는 밖으로 보내지 않음
 */
export const MAP_OVERLAY_IDS = ['trails', 'parks', 'attractions'] as const
export type MapOverlayId = typeof MAP_OVERLAY_IDS[number]
/** 시스템 장소 묶음 (설정 > 장소 가져오기에서 이름을 붙인 것) */
export type GroupOverlayId = `group:${string}`
export type OverlayId = MapOverlayId | GroupOverlayId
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

/** 저장된 "끈 묶음" 해석. 새로 생긴 묶음은 켜진 채로 나옴 */
export function parseHiddenGroups(value: string | null): string[] {
  try {
    const saved: unknown = JSON.parse(value || '[]')
    return Array.isArray(saved) ? saved.filter(name => typeof name === 'string') : []
  } catch {
    return []
  }
}

const GROUP_ICONS: [RegExp, string][] = [
  [/사찰|절$|temple/i, ATTRACTION_ICONS.temple],
  [/캠핑|야영|camp/i, '⛺'],
  [/휴양림|수목원|숲|forest/i, '🌲'],
  [/카페|커피|cafe|coffee/i, '☕'],
  [/맛집|식당|음식|food|restaurant/i, '🍽️'],
  [/해수욕장|해변|beach/i, ATTRACTION_ICONS.beach],
  [/박물관|미술관|museum/i, ATTRACTION_ICONS.museum]
]

export const groupIcon = (name: string) => GROUP_ICONS.find(([re]) => re.test(name))?.[1] ?? '📍'

export interface NearbyPlace {
  overlay: 'attractions' | GroupOverlayId
  name: string
  nameEn: string
  lat: number
  lng: number
  rank: number
  icon: string
}

/** 관광지와 묶음에 함께 든 같은 곳으로 보는 거리 */
const SAME_PLACE_METERS = 1000

/**
 * 경로들 주위의 관광지와 묶음 장소를 유명한 순(같으면 경로에 가까운 순)으로 돌려줌. 경로가 없으면 비움
 * - 묶음에 관광지와 같은 곳이 있으면 묶음 쪽만 남기고 유명한 정도를 물려받음
 */
export function placesNearRoutes(attractions: Attraction[], groups: MapPlaceGroup[], routes: LatLngPair[][]): NearbyPlace[] {
  const found: { place: NearbyPlace, distance: number }[] = []
  const add = (place: NearbyPlace) => {
    const distance = Math.min(Infinity, ...routes.map(route => distanceToRoute(place.lat, place.lng, route)))
    if (distance <= NEAR_ROUTE_METERS) found.push({ place, distance })
  }
  for (const [name, nameEn, lat, lng, rank, kind] of attractions) {
    add({ overlay: 'attractions', name, nameEn, lat, lng, rank, icon: ATTRACTION_ICONS[kind] })
  }
  const famous = [...found]
  const replaced = new Set<NearbyPlace>()
  for (const group of groups) {
    for (const [name, lat, lng] of group.places) {
      const same = famous.find(({ place }) => place.name === name && distanceMeters(place.lat, place.lng, lat, lng) <= SAME_PLACE_METERS)?.place
      const before = found.length
      add({ overlay: `group:${group.name}`, name, nameEn: same?.nameEn ?? '', lat, lng, rank: same?.rank ?? 0, icon: groupIcon(group.name) })
      if (same && found.length > before) replaced.add(same)
    }
  }
  return found
    .filter(({ place }) => !replaced.has(place))
    .sort((a, b) => b.place.rank - a.place.rank || a.distance - b.distance)
    .map(({ place }) => place)
}

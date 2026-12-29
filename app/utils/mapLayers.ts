/**
 * 지도 배경(타일) 목록과 규칙 — app/composables/useLeafletMap.ts 가 네 지도에 똑같이 붙임
 */

export const MAP_BASE_IDS = ['osm', 'vworld', 'vworldSatellite'] as const
export type MapBaseId = typeof MAP_BASE_IDS[number]
export const DEFAULT_MAP_BASE: MapBaseId = 'osm'

export type VworldLayer = 'Base' | 'Satellite' | 'Hybrid'

export interface TileCoords {
  x: number
  y: number
  z: number
}

/** 배경마다 겹쳐 놓는 VWorld 레이어 (아래 → 위) */
export const VWORLD_BASE_LAYERS: Record<Exclude<MapBaseId, 'osm'>, VworldLayer[]> = {
  vworld: ['Base'],
  vworldSatellite: ['Satellite', 'Hybrid']
}

export const MAP_MAX_ZOOM = 19
/** VWorld 타일이 있는 가장 먼 확대 단계 */
export const VWORLD_MIN_ZOOM = 6
/** 이 단계부터 한반도 밖은 위성이 없고, 일반 지도는 이름·길이 없는 단색 타일이 "정상"으로 온다 */
export const VWORLD_REGION_ZOOM = 9

const VWORLD_ORIGIN = 'https://api.vworld.kr/'
const VWORLD_EXT: Record<VworldLayer, string> = { Base: 'png', Satellite: 'jpeg', Hybrid: 'png' }

/** 겹치는 레이어의 빈 칸 (Leaflet 의 emptyImageUrl 은 "불러오는 중"으로 다뤄져 쓰지 않음) */
export const TRANSPARENT_TILE = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%221%22 height=%221%22/%3E'

/** 한반도와 주변 바다 [위도, 경도]. 대마도·규슈·중국 쪽은 빠지고 제주·울릉도·독도·백령도는 들어감 */
const KOREA_REGION: [number, number][] = [
  [39.0, 124.0], [39.9, 123.9], [40.15, 124.35], [40.5, 125.0], [41.15, 126.25], [41.8, 126.9],
  [41.45, 128.1], [42.0, 128.05], [42.3, 129.2], [43.0, 129.9], [42.3, 130.75], [39.0, 130.5],
  [38.3, 132.3], [36.8, 132.3], [35.6, 130.1], [34.85, 129.2], [34.4, 128.8], [33.6, 127.6],
  [31.9, 126.0], [31.9, 125.0], [33.5, 124.5], [37.5, 124.0]
]

export function isInVworldRegion(lat: number, lng: number): boolean {
  let inside = false
  for (let i = 0, j = KOREA_REGION.length - 1; i < KOREA_REGION.length; j = i++) {
    const [latA, lngA] = KOREA_REGION[i]!
    const [latB, lngB] = KOREA_REGION[j]!
    if ((latA > lat) !== (latB > lat) && lng < ((lngB - lngA) * (lat - latA)) / (latB - latA) + lngA) inside = !inside
  }
  return inside
}

export function tileCenter({ x, y, z }: TileCoords): { lat: number, lng: number } {
  const n = 2 ** z
  return {
    lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI,
    lng: ((x + 0.5) / n) * 360 - 180
  }
}

/** 이 칸을 VWorld 에서 받을지 (아니면 OSM) */
export function usesVworldTile(coords: TileCoords): boolean {
  if (coords.z < VWORLD_MIN_ZOOM) return false
  if (coords.z < VWORLD_REGION_ZOOM) return true
  const { lat, lng } = tileCenter(coords)
  return isInVworldRegion(lat, lng)
}

export function osmTileUrl({ x, y, z }: TileCoords): string {
  return `https://${'abc'[Math.abs(x + y) % 3]}.tile.openstreetmap.org/${z}/${x}/${y}.png`
}

/** VWorld 는 OSM 과 달리 y 가 먼저, x 가 나중 */
export function vworldTileUrl(key: string, layer: VworldLayer, { x, y, z }: TileCoords): string {
  return `${VWORLD_ORIGIN}req/wmts/1.0.0/${encodeURIComponent(key)}/${layer}/${z}/${y}/${x}.${VWORLD_EXT[layer]}`
}

export const isVworldTileUrl = (url: string) => url.startsWith(VWORLD_ORIGIN)

export function parseMapBase(value: unknown): MapBaseId {
  return (MAP_BASE_IDS as readonly unknown[]).includes(value) ? value as MapBaseId : DEFAULT_MAP_BASE
}

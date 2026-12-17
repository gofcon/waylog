/** 지구 평균 반지름 (미터) */
export const EARTH_RADIUS_METERS = 6371000

const toRad = (deg: number) => (deg * Math.PI) / 180

/** 두 위경도 좌표 간 거리 (Haversine, 미터) — 서버·클라이언트 공용 */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a
    = Math.sin(dLat / 2) ** 2
      + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** 두 위경도 좌표 간 거리 (킬로미터) */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  return distanceMeters(lat1, lng1, lat2, lng2) / 1000
}

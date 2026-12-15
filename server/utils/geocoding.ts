import { getDb } from './db'
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  findRadiusDuplicate,
  formatCoordKey,
  isExactDuplicateLocation,
  isUpgradableLocationSource,
  selectBestSavedLocation,
  type SavedLocationCandidate
} from './locationMatcher'
import { getPrimaryAdminUserId, SYSTEM_LOCATION_SQL_EXPR } from './security'

const memoryCache = new Map<string, { title: string, address: string, source: string }>()

export function clearMemoryCache() {
  memoryCache.clear()
}

export async function getKakaoApiKey(): Promise<string | undefined> {
  if (process.env.KAKAO_REST_API_KEY && process.env.KAKAO_REST_API_KEY.trim()) {
    return process.env.KAKAO_REST_API_KEY.trim()
  }
  try {
    const db = await getDb()
    const row = await db.get<{ value?: string }>('SELECT value FROM settings WHERE key = \'kakao_api_key\'')
    return row?.value?.trim() || undefined
  } catch {
    return undefined
  }
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  kakaoApiKey?: string,
  userId?: string | null
): Promise<{ title: string, address: string, source?: string, fromCache?: boolean }> {
  const effectiveKey = kakaoApiKey || (await getKakaoApiKey())
  const hasKakaoKey = Boolean(effectiveKey && effectiveKey.trim())
  const normalizedUserId = typeof userId === 'string' && userId.trim() ? userId.trim() : null

  // 약 1m 단위(소수점 5자리) + 사용자 범위로 메모리 캐시 키 생성 (개인 커스텀 격리)
  const coordKey = formatCoordKey(lat, lng, 5)
  const cacheKey = `${normalizedUserId || '__sys__'}|${coordKey}`

  // 1단계: 메모리 캐시 확인 (프로세스 내 초고속 조회)
  if (memoryCache.has(cacheKey)) {
    const mem = memoryCache.get(cacheKey)!
    if (!isUpgradableLocationSource(mem.source) || !hasKakaoKey) {
      return { title: mem.title, address: mem.address, source: mem.source, fromCache: true }
    }
  }

  const db = await getDb()

  // 2단계: DB(location_cache)에 저장된 위치 정보 확인 (개인 커스텀 우선 > 시스템 공용)
  let nearbyCandidates: SavedLocationCandidate[] = []
  try {
    const latDelta = 0.012 // 약 1.3km (최대 반경 1000m 여유 커버)
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180))
    const lngDelta = latDelta / cosLat

    const memberOrgIds: string[] = []
    if (normalizedUserId) {
      const orgRows = await db.all<{ organizationId: string }>(
        'SELECT organizationId FROM member WHERE userId = ?',
        [normalizedUserId]
      )
      for (const r of orgRows) {
        if (r.organizationId) memberOrgIds.push(r.organizationId)
      }
    }

    const queryParams: SqlArg[] = [
      DEFAULT_LOCATION_RADIUS_METERS,
      lat - latDelta,
      lat + latDelta,
      lng - lngDelta,
      lng + lngDelta
    ]

    const scopeParts = [SYSTEM_LOCATION_SQL_EXPR]
    if (normalizedUserId) {
      scopeParts.push('lc.user_id = ?')
      queryParams.push(normalizedUserId)
    }
    if (memberOrgIds.length > 0) {
      scopeParts.push(`lc.organization_id IN (${memberOrgIds.map(() => '?').join(',')})`)
      queryParams.push(...memberOrgIds)
    }
    const scopeClause = `(${scopeParts.join(' OR ')})`

    nearbyCandidates = await db.all<SavedLocationCandidate>(
      `
      SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
             COALESCE(lc.radius, ?) as radius, lc.user_id, lc.organization_id,
             UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn
      FROM location_cache lc
      LEFT JOIN user u ON lc.user_id = u.id
      WHERE lc.lat BETWEEN ? AND ? AND lc.lng BETWEEN ? AND ?
        AND ${scopeClause}
    `,
      queryParams
    )

    const bestMatch = selectBestSavedLocation(nearbyCandidates, lat, lng, hasKakaoKey, normalizedUserId, memberOrgIds)
    if (bestMatch) {
      const matchedResult = {
        title: bestMatch.title,
        address: bestMatch.address,
        source: bestMatch.source
      }
      memoryCache.set(cacheKey, matchedResult)
      return { ...matchedResult, fromCache: true }
    }
  } catch (err: unknown) {
    console.warn('[SavedLocations] DB 조회 실패:', getErrorMessage(err))
  }

  // 3단계: DB에 없는 경우에만 외부 API 호출 진행 (자동 수집 결과는 시스템 공용 user_id=NULL로 저장)
  // 3-1. 카카오 로컬 API 시도 (API 키가 등록되어 있는 경우)
  if (hasKakaoKey && effectiveKey) {
    try {
      const kakaoResult = await fetchKakaoAddress(lat, lng, effectiveKey.trim())
      if (kakaoResult && kakaoResult.title) {
        await saveLocationToDb(db, nearbyCandidates, coordKey, lat, lng, kakaoResult.title, kakaoResult.address, 'kakao')
        memoryCache.set(cacheKey, { ...kakaoResult, source: 'kakao' })
        return { ...kakaoResult, source: 'kakao', fromCache: false }
      }
    } catch (err: unknown) {
      console.warn('카카오 지오코딩 실패, OpenStreetMap으로 폴백:', getErrorMessage(err))
    }
  }

  // 3-2. 기본 동작: OpenStreetMap Nominatim (무료, 키 불필요)
  try {
    const osmResult = await fetchOsmAddress(lat, lng)
    if (osmResult && osmResult.title) {
      await saveLocationToDb(db, nearbyCandidates, coordKey, lat, lng, osmResult.title, osmResult.address, 'osm')
      memoryCache.set(cacheKey, { ...osmResult, source: 'osm' })
      return { ...osmResult, source: 'osm', fromCache: false }
    }
  } catch (err: unknown) {
    console.warn('OpenStreetMap 지오코딩 실패:', getErrorMessage(err))
  }

  const fallback = { title: '방문 장소', address: `좌표 (${lat.toFixed(5)}, ${lng.toFixed(5)})`, source: 'fallback' }
  memoryCache.set(cacheKey, fallback)
  return { ...fallback, fromCache: false }
}

async function saveLocationToDb(
  db: Awaited<ReturnType<typeof getDb>>,
  _nearbyCandidates: SavedLocationCandidate[],
  coordKey: string,
  lat: number,
  lng: number,
  title: string,
  address: string,
  source: string
) {
  try {
    // 저장 직전 최신 근접 행 재조회 (동시 요청으로 인한 완전 중복 삽입 방지)
    const latDelta = 0.002 // 약 220m
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180))
    const lngDelta = latDelta / cosLat

    // 저장 직전 시스템 공용(admin_yn = 'Y' 소유) 최신 근접 행만 재조회 (일반 사용자 개인 커스텀은 건드리지 않음)
    const systemOwnerId = await getPrimaryAdminUserId(db)
    const latestNearby = await db.all<SavedLocationCandidate>(
      `
      SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
             COALESCE(lc.radius, ?) as radius, lc.user_id,
             UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn
      FROM location_cache lc
      LEFT JOIN user u ON lc.user_id = u.id
      WHERE lc.lat BETWEEN ? AND ? AND lc.lng BETWEEN ? AND ?
        AND ${SYSTEM_LOCATION_SQL_EXPR}
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, lat - latDelta, lat + latDelta, lng - lngDelta, lng + lngDelta]
    )

    // 1) 완전 중복(동일 좌표 + 동일 표시명/주소) 항목이 이미 있으면 삽입 생략
    const exactDup = latestNearby.find(row =>
      isExactDuplicateLocation(row, { lat, lng, title, address, radius: DEFAULT_LOCATION_RADIUS_METERS })
    )
    if (exactDup) {
      return
    }

    // 2) 반경 내 기존 자동 수집(kakao/osm) 항목이 있으면 새로 쌓지 않고 해당 id를 갱신
    const dup = findRadiusDuplicate(latestNearby, lat, lng, {
      mode: 'autoGeocode',
      radiusMeters: DEFAULT_LOCATION_RADIUS_METERS
    })

    if (dup && dup.id !== undefined) {
      await db.run(
        `
        UPDATE location_cache
        SET coord_key = ?,
            lat = ?,
            lng = ?,
            title = ?,
            address = ?,
            source = ?,
            user_id = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `,
        [coordKey, lat, lng, title, address, source, systemOwnerId, dup.id]
      )
      return
    }

    await db.run(
      `
      INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, user_id, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `,
      [coordKey, lat, lng, title, address, source, DEFAULT_LOCATION_RADIUS_METERS, systemOwnerId]
    )
  } catch (err: unknown) {
    console.warn('[SavedLocations] DB 저장 실패:', getErrorMessage(err))
  }
}

interface KakaoCoordDoc {
  road_address?: { building_name?: string, address_name: string, road_name?: string } | null
  address?: { region_3depth_name?: string, region_2depth_name?: string, address_name: string } | null
}

interface KakaoPlaceDoc {
  place_name: string
  road_address_name?: string
  address_name?: string
}

interface OsmReverseResponse {
  display_name?: string
  address?: {
    road?: string
    quarter?: string
    suburb?: string
    neighbourhood?: string
    village?: string
    city?: string
    town?: string
    county?: string
    amenity?: string
    shop?: string
    building?: string
    tourism?: string
  }
}

// 카카오 로컬 API 호출 (고품질 상호명/랜드마크 매핑)
async function fetchKakaoAddress(lat: number, lng: number, apiKey: string) {
  const headers = { Authorization: `KakaoAK ${apiKey}` }

  // 1. coord2address (도로명 주소 및 공식 건물명/단지명 조회)
  let doc: KakaoCoordDoc | null = null
  try {
    const addressUrl = `https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${lng}&y=${lat}&input_coord=WGS84`
    const res = await $fetch<{ documents?: KakaoCoordDoc[] }>(addressUrl, { headers })
    if (res.documents && res.documents.length > 0) {
      doc = res.documents[0] ?? null
    }
  } catch (err: unknown) {
    console.warn('[Kakao coord2address] 오류:', getErrorMessage(err))
  }

  const road = doc?.road_address
  const land = doc?.address

  // 1순위: 공식 건물명/단지명/아파트명이 있는 경우
  if (road?.building_name && road.building_name.trim()) {
    return {
      title: road.building_name.trim(),
      address: road.address_name + ` (${road.building_name.trim()})`
    }
  }

  // 2순위: 반경 60m 이내 지하철역 확인 (핵심 대중교통 랜드마크)
  try {
    const sw8Url = `https://dapi.kakao.com/v2/local/search/category.json?category_group_code=SW8&x=${lng}&y=${lat}&radius=60&sort=distance`
    const sw8Res = await $fetch<{ documents?: KakaoPlaceDoc[] }>(sw8Url, { headers })
    if (sw8Res.documents && sw8Res.documents.length > 0) {
      const station = sw8Res.documents[0]
      return {
        title: station.place_name,
        address: station.road_address_name || station.address_name || (road?.address_name ?? '')
      }
    }
  } catch { /* ignore */ }

  // 3순위: 반경 20m 초근접 장소 확인 (공공기관, 문화시설, 관광명소, 음식점, 카페)
  const nearbyCategories = ['PO3', 'CT1', 'AT4', 'FD6', 'CE7']
  for (const cat of nearbyCategories) {
    try {
      const catUrl = `https://dapi.kakao.com/v2/local/search/category.json?category_group_code=${cat}&x=${lng}&y=${lat}&radius=20&sort=distance`
      const catRes = await $fetch<{ documents?: KakaoPlaceDoc[] }>(catUrl, { headers })
      if (catRes.documents && catRes.documents.length > 0) {
        const place = catRes.documents[0]
        return {
          title: place.place_name,
          address: place.road_address_name || place.address_name || (road?.address_name ?? '')
        }
      }
    } catch { /* ignore */ }
  }

  // 4순위: 도로명 및 동명 조합 (예: "새솔동 수노을중앙로", "본오동 해안로")
  if (road) {
    const regionName = land?.region_3depth_name || land?.region_2depth_name || ''
    const title = regionName && road.road_name
      ? `${regionName} ${road.road_name}`
      : (road.road_name || road.address_name || '방문 장소')

    return {
      title,
      address: road.address_name
    }
  }

  if (land) {
    return {
      title: `${land.region_3depth_name || land.region_2depth_name || '방문'} 일대`,
      address: land.address_name
    }
  }

  return null
}

// OpenStreetMap Nominatim 호출 (기본 동작)
async function fetchOsmAddress(lat: number, lng: number) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=ko`
  const res = await $fetch<OsmReverseResponse>(url, {
    headers: {
      'User-Agent': 'WaylogApp/1.0'
    }
  })

  if (res && res.address) {
    const addr = res.address
    const road = addr.road || ''
    const quarter = addr.quarter || addr.suburb || addr.neighbourhood || addr.village || ''
    const city = addr.city || addr.town || addr.county || ''
    const building = addr.amenity || addr.shop || addr.building || addr.tourism || ''

    // 제목 결정: 특정 건물/상점명이 있으면 그것, 없으면 '월명동 구영3길' 형태
    let title: string
    if (building) {
      title = building
    } else if (quarter && road) {
      title = `${quarter} ${road}`
    } else if (quarter) {
      title = `${quarter} 일대`
    } else if (city && road) {
      title = `${city} ${road}`
    } else {
      title = '방문 장소'
    }

    const fullAddress = res.display_name || [city, quarter, road].filter(Boolean).join(' ')

    return {
      title,
      address: fullAddress
    }
  }

  return null
}

import { distanceMeters } from '../../shared/utils/geo.ts'

export const DEFAULT_LOCATION_RADIUS_METERS = 30
export const MIN_LOCATION_RADIUS_METERS = 10
export const MAX_LOCATION_RADIUS_METERS = 1000

export interface SavedLocationCandidate {
  id?: number
  coord_key: string
  lat: number
  lng: number
  title: string
  address: string
  source: string
  radius?: number | null
  user_id?: string | null
  organization_id?: string | null
  /** 장소가 든 묶음 (가져오기에서만 채움) */
  groups?: string[]
  owner_admin_yn?: 'Y' | 'N' | string | null
  scope?: 'personal' | 'org' | 'system'
}

/**
 * 저장된 위치 후보가 시스템 공용(관리자 admin_yn = 'Y' 소유 또는 system)인지 판별
 */
export function isSystemLocationCandidate(row: SavedLocationCandidate): boolean {
  if (row.scope === 'system') return true
  if (row.scope === 'personal' || row.scope === 'org') return false
  // user_id가 'system'이거나 비어 있으면 LEFT JOIN user의 COALESCE('N')과 무관하게 항상 시스템 공용
  if (!row.user_id || row.user_id === 'system') return true
  if (typeof row.owner_admin_yn === 'string' && row.owner_admin_yn.trim() !== '') {
    return row.owner_admin_yn.trim().toUpperCase() === 'Y'
  }
  return false
}

export interface MatchedSavedLocation extends SavedLocationCandidate {
  radius: number
  distanceMeters: number
}

export function formatCoordKey(lat: number, lng: number, precision = 5): string {
  return `${lat.toFixed(precision)},${lng.toFixed(precision)}`
}

export function normalizeLocationRadius(
  value: unknown,
  fallback = DEFAULT_LOCATION_RADIUS_METERS
): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(MIN_LOCATION_RADIUS_METERS, Math.min(MAX_LOCATION_RADIUS_METERS, Math.round(num)))
}

export function isUpgradableLocationSource(source?: string | null): boolean {
  return !source || source === 'osm' || source === 'fallback'
}

export function getLocationSourcePriority(
  source?: string | null,
  isPersonal = false,
  isOrgShared = false
): number {
  let base: number
  switch (source) {
    case 'custom':
      base = 3
      break
    case 'naver':
    case 'google':
    case 'csv':
    case 'import':
      base = 2
      break
    case 'kakao':
      base = 1
      break
    default:
      base = 0
      break
  }
  // 우선순위: 개인 커스텀(+20) > 조직 공유 커스텀(+10) > 시스템 공용(+0)
  if (isPersonal) return base + 20
  if (isOrgShared) return base + 10
  return base
}

/** 두 좌표 간 거리 (미터) — shared/utils/geo.ts 재노출 */
export const calculateDistanceMeters = distanceMeters

/**
 * 저장된 위치(location_cache) 후보들 중 주어진 GPS 좌표와 일치하는 최적 항목 선택
 * - 타인의 개인 설정(row.user_id !== currentUserId)은 제외하고 시스템 공용(user_id IS NULL) + 본인 설정만 대상
 * - 저장된 radius(기본 30m, 10~1000m) 반경 이내인 항목만 대상
 * - Kakao API 키가 설정되어 있으면 시스템 저품질 소스(osm/fallback)는 업그레이드 대상이므로 스킵
 * - 우선순위: 본인 개별 설정(user_id 일치) > 시스템 커스텀(admin) > 시스템 외부 임포트 > 카카오 > OSM, 동순위 시 가장 가까운 거리 우선
 */
export function selectBestSavedLocation(
  candidates: SavedLocationCandidate[],
  lat: number,
  lng: number,
  hasKakaoKey: boolean,
  currentUserId?: string | null,
  allowedOrgIds?: Set<string> | string[] | null
): MatchedSavedLocation | null {
  if (!candidates || candidates.length === 0) return null

  const orgIdSet = allowedOrgIds
    ? (allowedOrgIds instanceof Set ? allowedOrgIds : new Set(allowedOrgIds.filter(Boolean)))
    : null

  const matched: (MatchedSavedLocation & { _isPersonal: boolean, _isOrgShared: boolean })[] = []

  for (const row of candidates) {
    if (!row.title || !row.title.trim()) continue
    const isOrgShared = Boolean(
      row.organization_id && orgIdSet && orgIdSet.has(row.organization_id)
    )
    const isSystem = !isOrgShared && isSystemLocationCandidate(row)
    const isPersonal = !isSystem && !isOrgShared && Boolean(currentUserId && row.user_id === currentUserId)

    // 다른 일반 사용자의 비공유 개인 위치는 절대 노출/매칭하지 않음
    if (!isSystem && !isOrgShared && !isPersonal) continue

    if (!isPersonal && !isOrgShared && hasKakaoKey && isUpgradableLocationSource(row.source)) continue

    const effectiveRadius = normalizeLocationRadius(row.radius, DEFAULT_LOCATION_RADIUS_METERS)
    const distanceMeters = calculateDistanceMeters(lat, lng, row.lat, row.lng)

    if (distanceMeters <= effectiveRadius) {
      matched.push({
        ...row,
        radius: effectiveRadius,
        distanceMeters,
        _isPersonal: isPersonal,
        _isOrgShared: isOrgShared
      })
    }
  }

  if (matched.length === 0) return null

  matched.sort((a, b) => {
    const prioDiff
      = getLocationSourcePriority(b.source, b._isPersonal, b._isOrgShared)
        - getLocationSourcePriority(a.source, a._isPersonal, a._isOrgShared)
    if (prioDiff !== 0) return prioDiff
    return a.distanceMeters - b.distanceMeters
  })

  const winner = matched[0]
  if (!winner) return null
  const { _isPersonal: _, _isOrgShared: _org, ...clean } = winner
  return clean
}

function normalizeTitleForDedup(title?: string | null): string {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
}

function normalizeAddressForDedup(address?: string | null): string {
  return String(address || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
}

/**
 * 완전 중복 위치 판별:
 * 1) 동일 표시명 + (반경 이내 또는 동일 주소)
 * 2) 초근접 동일 좌표(<= 2m) + 동일 표시명 또는 동일 비어있지 않은 주소(상호명이 동일하거나 자동 수집 중복일 때)
 * -> 서로 다른 상호명(예: "1층 스타벅스" vs "3층 치과")은 같은 좌표라도 별도 항목으로 허용되어 트리로 묶임
 */
export function isExactDuplicateLocation(
  existing: Pick<SavedLocationCandidate, 'lat' | 'lng' | 'title' | 'address' | 'radius'>,
  incoming: Pick<SavedLocationCandidate, 'lat' | 'lng' | 'title' | 'address' | 'radius'>
): boolean {
  const dist = calculateDistanceMeters(existing.lat, existing.lng, incoming.lat, incoming.lng)
  const existingTitle = normalizeTitleForDedup(existing.title)
  const incomingTitle = normalizeTitleForDedup(incoming.title)
  const existingAddr = normalizeAddressForDedup(existing.address)
  const incomingAddr = normalizeAddressForDedup(incoming.address)

  const sameTitle = Boolean(existingTitle && incomingTitle && existingTitle === incomingTitle)
  const sameAddress = Boolean(existingAddr && incomingAddr && existingAddr === incomingAddr)
  const maxRadius = Math.max(
    normalizeLocationRadius(existing.radius, DEFAULT_LOCATION_RADIUS_METERS),
    normalizeLocationRadius(incoming.radius, DEFAULT_LOCATION_RADIUS_METERS)
  )

  // 1) 같은 이름이 반경 내에 이미 있으면 완전 중복
  if (sameTitle && dist <= maxRadius) return true
  // 2) 같은 이름 + 같은 주소면 좌표가 약간 달라도 중복
  if (sameTitle && sameAddress) return true
  // 3) 완전히 동일한 좌표(<= 2m)에 이름도 비어있거나 동일하면 중복
  if (dist <= 2 && (!incomingTitle || sameTitle)) return true

  return false
}

/**
 * 반경(radius) 기반 중복 위치 판별 헬퍼
 * - autoGeocode 모드: 자동 수집 소스(kakao/osm/fallback) 중 반경 이내 가장 가까운 기존 항목 반환 (업데이트/중복방지용)
 * - namedPlace 모드: 완전 중복(동일 명칭이 반경/동일주소 내 존재) 시 중복으로 판별 (서로 다른 상호명은 별도 저장 허용)
 */
export function findRadiusDuplicate(
  candidates: SavedLocationCandidate[],
  lat: number,
  lng: number,
  options?: {
    mode?: 'autoGeocode' | 'namedPlace'
    title?: string
    address?: string
    radiusMeters?: number
  }
): MatchedSavedLocation | null {
  if (!candidates || candidates.length === 0) return null

  const mode = options?.mode || 'autoGeocode'
  const incomingRadius = normalizeLocationRadius(options?.radiusMeters, DEFAULT_LOCATION_RADIUS_METERS)
  const incoming = {
    lat,
    lng,
    title: options?.title || '',
    address: options?.address || '',
    radius: incomingRadius
  }

  let best: MatchedSavedLocation | null = null

  for (const row of candidates) {
    const rowRadius = normalizeLocationRadius(row.radius, DEFAULT_LOCATION_RADIUS_METERS)
    const distanceMeters = calculateDistanceMeters(lat, lng, row.lat, row.lng)

    if (mode === 'namedPlace') {
      if (!isExactDuplicateLocation(row, incoming)) continue
    } else {
      // autoGeocode: 사용자 커스텀/외부 임포트 장소는 자동 지오코딩이 절대 덮어쓰지 않음
      if (getLocationSourcePriority(row.source) >= 2) continue
      const effectiveRadius = Math.max(rowRadius, incomingRadius)
      if (distanceMeters > effectiveRadius) continue
    }

    if (!best || distanceMeters < best.distanceMeters) {
      best = {
        ...row,
        radius: rowRadius,
        distanceMeters
      }
    }
  }

  return best
}

/** 같은 묶음에서 가져온 뒤 이름만 고친 장소. 다시 가져올 때 원래 이름으로 또 생기지 않게 함 */
export function findRenamedGroupPlace(
  candidates: SavedLocationCandidate[],
  lat: number,
  lng: number,
  groupName: string
): SavedLocationCandidate | null {
  return candidates.find(row =>
    row.id !== undefined
    && row.source === 'custom'
    && row.groups?.includes(groupName)
    && calculateDistanceMeters(lat, lng, row.lat, row.lng) <= 2
  ) ?? null
}

export interface GroupedLocationNode<T extends SavedLocationCandidate> {
  parent: T
  children: (T & { distance_from_parent: number })[]
  group_size: number
  latestUpdatedAt: string
}

/**
 * 반경(radius)이 겹치는 저장된 위치들을 부모-자식 트리 형태로 그룹화
 * - 대표(부모) 선정 우선순위: 출처 우선순위(custom > naver/google > kakao > osm) > 최신 수정일 > 낮은 id
 * - 앵커(부모) 기준 반경(Math.max(parent.radius, row.radius)) 이내 항목들을 자식으로 편입 (연쇄 확장 방지)
 */
export function groupLocationsByRadius<
  T extends SavedLocationCandidate & { id?: number, updated_at?: string, created_at?: string }
>(rows: T[], currentUserId?: string | null, activeOrgId?: string | null): GroupedLocationNode<T>[] {
  if (!rows || rows.length === 0) return []

  const sorted = [...rows].sort((a, b) => {
    const orgA = Boolean(activeOrgId && a.organization_id === activeOrgId)
    const orgB = Boolean(activeOrgId && b.organization_id === activeOrgId)
    const personalA = !orgA && !isSystemLocationCandidate(a) && Boolean(currentUserId && a.user_id === currentUserId)
    const personalB = !orgB && !isSystemLocationCandidate(b) && Boolean(currentUserId && b.user_id === currentUserId)
    const prioA = getLocationSourcePriority(a.source, personalA, orgA)
    const prioB = getLocationSourcePriority(b.source, personalB, orgB)
    if (prioB !== prioA) return prioB - prioA
    const tsA = a.updated_at || a.created_at || ''
    const tsB = b.updated_at || b.created_at || ''
    if (tsA !== tsB) return tsB.localeCompare(tsA)
    return (a.id ?? 0) - (b.id ?? 0)
  })

  const groups: GroupedLocationNode<T>[] = []

  for (const row of sorted) {
    const rowRadius = normalizeLocationRadius(row.radius, DEFAULT_LOCATION_RADIUS_METERS)
    let bestGroup: GroupedLocationNode<T> | null = null
    let bestDist = Infinity

    for (const g of groups) {
      const parentRadius = normalizeLocationRadius(g.parent.radius, DEFAULT_LOCATION_RADIUS_METERS)
      const effectiveRadius = Math.max(parentRadius, rowRadius)

      // 빠른 바운딩 체크 (~0.012도 이상 차이나면 1km 초과이므로 Haversine 생략)
      if (Math.abs(g.parent.lat - row.lat) > 0.012 || Math.abs(g.parent.lng - row.lng) > 0.015) {
        continue
      }

      const dist = calculateDistanceMeters(g.parent.lat, g.parent.lng, row.lat, row.lng)
      if (dist <= effectiveRadius && dist < bestDist) {
        bestDist = dist
        bestGroup = g
      }
    }

    const rowTs = row.updated_at || row.created_at || ''
    if (bestGroup) {
      bestGroup.children.push({
        ...row,
        distance_from_parent: Math.round(bestDist)
      })
      bestGroup.group_size = 1 + bestGroup.children.length
      if (rowTs > bestGroup.latestUpdatedAt) {
        bestGroup.latestUpdatedAt = rowTs
      }
    } else {
      groups.push({
        parent: row,
        children: [],
        group_size: 1,
        latestUpdatedAt: rowTs
      })
    }
  }

  // 자식 행은 부모로부터 가까운 거리순 정렬
  for (const g of groups) {
    g.children.sort((a, b) => {
      if (a.distance_from_parent !== b.distance_from_parent) {
        return a.distance_from_parent - b.distance_from_parent
      }
      return (a.id ?? 0) - (b.id ?? 0)
    })
  }

  // 그룹은 최근 갱신 순으로 정렬
  groups.sort((a, b) => {
    if (a.latestUpdatedAt !== b.latestUpdatedAt) {
      return b.latestUpdatedAt.localeCompare(a.latestUpdatedAt)
    }
    return (b.parent.id ?? 0) - (a.parent.id ?? 0)
  })

  return groups
}

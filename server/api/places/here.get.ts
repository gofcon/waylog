import { resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import { attachDeviceMetaToEvents } from '../../utils/deviceMatcher'
import { attachPhotosToEvents, resolvePhotoClientUrl } from '../../utils/photoStorage'
import { buildNodeAliasMap, NODE_LINKABLE_SOURCES } from '../../utils/nodeLinks'
import { selectBestSavedLocation, type SavedLocationCandidate } from '../../utils/locationMatcher'
import { refineTimelineEvents, type RawTimelineRow } from '../../utils/timelineRefiner'
import { apiError } from '../../utils/apiError'
import { distanceMeters } from '#shared/utils/geo'
import type {
  EventPhoto,
  HereHistoryResponse,
  HereLinkedItem,
  HerePhotoRecord,
  HerePlaceInfo,
  HereVisitRecord
} from '#shared/types/domain'

const DEFAULT_RADIUS_METERS = 150
const MIN_RADIUS_METERS = 30
const MAX_RADIUS_METERS = 2000
const LOCATION_CACHE_SCAN_RADIUS = 1000
const EARTH_METERS_PER_DEGREE_LAT = 111320

function buildBoundingBox(lat: number, lng: number, radiusMeters: number) {
  const padded = radiusMeters * 1.15
  const dLat = padded / EARTH_METERS_PER_DEGREE_LAT
  const cosLat = Math.max(Math.abs(Math.cos((lat * Math.PI) / 180)), 0.01)
  const dLng = padded / (EARTH_METERS_PER_DEGREE_LAT * cosLat)
  return {
    minLat: lat - dLat,
    maxLat: lat + dLat,
    minLng: lng - dLng,
    maxLng: lng + dLng
  }
}

function parseEndTime(metadataJson?: string | null): string | null {
  if (!metadataJson) return null
  try {
    const parsed = JSON.parse(metadataJson) as { endTime?: unknown }
    return typeof parsed?.endTime === 'string' && parsed.endTime ? parsed.endTime : null
  } catch {
    return null
  }
}

export default defineEventHandler(async (event): Promise<HereHistoryResponse> => {
  const query = getQuery(event)
  const lat = Number(query.lat)
  const lng = Number(query.lng)
  const rawRadius = Number(query.radius)

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw apiError(400, 'INVALID_INPUT', '유효한 위도/경도 좌표가 필요합니다.')
  }

  const radius = Number.isFinite(rawRadius)
    ? Math.max(MIN_RADIUS_METERS, Math.min(MAX_RADIUS_METERS, Math.round(rawRadius)))
    : DEFAULT_RADIUS_METERS

  const [db, scope] = await Promise.all([
    getDb(),
    resolveDataScope(event, (query.orgId as string) || null)
  ])

  const rowScope = eventScopeCondition('e', scope)
  const searchBox = buildBoundingBox(lat, lng, radius)
  const cacheBox = buildBoundingBox(lat, lng, Math.max(radius, LOCATION_CACHE_SCAN_RADIUS))

  const linkableSourcesSql = NODE_LINKABLE_SOURCES.map(s => `'${s}'`).join(', ')

  // 1. 저장된 장소 후보, 반경 내 방문 이벤트, 좌표가 있는 인근 메모/지출, EXIF 좌표가 있는 인근 사진을 병렬 조회
  const [cacheRows, rawLocationRows, rawNearbyItemRows, rawNearbyPhotoRows] = await Promise.all([
    db.all<SavedLocationCandidate>(
      `SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source, lc.radius,
              lc.user_id, lc.organization_id, u.admin_yn as owner_admin_yn
       FROM location_cache lc
       LEFT JOIN user u ON lc.user_id = u.id
       WHERE lc.lat BETWEEN ? AND ?
         AND lc.lng BETWEEN ? AND ?`,
      [cacheBox.minLat, cacheBox.maxLat, cacheBox.minLng, cacheBox.maxLng]
    ),
    db.all<RawTimelineRow>(
      `SELECT e.*,
              u.name as user_name,
              u.email as user_email,
              u.image as user_image
       FROM timeline_events e
       LEFT JOIN user u ON e.user_id = u.id
       WHERE e.lat BETWEEN ? AND ?
         AND e.lng BETWEEN ? AND ?
         AND e.source IN ('timeline', 'owntracks', 'manual')
         AND e.category = 'location'
         AND (e.is_hidden IS NULL OR e.is_hidden = 0)
         AND ${rowScope.sql}
       ORDER BY e.timestamp ASC
       LIMIT 3000`,
      [searchBox.minLat, searchBox.maxLat, searchBox.minLng, searchBox.maxLng, ...rowScope.args]
    ),
    db.all<{
      id: string
      journal_date: string
      source: string
      category: string
      timestamp: string
      title: string
      description: string | null
      amount: number | null
      lat: number
      lng: number
      metadata_json: string | null
      node_event_id: string | null
      node_link_source: string | null
    }>(
      `SELECT e.id, e.journal_date, e.source, e.category, e.timestamp,
              COALESCE(e.custom_title, e.title) as title,
              COALESCE(e.description, '') as description,
              e.amount, e.lat, e.lng, e.metadata_json, e.node_event_id, e.node_link_source
       FROM timeline_events e
       WHERE e.lat BETWEEN ? AND ?
         AND e.lng BETWEEN ? AND ?
         AND e.source IN (${linkableSourcesSql})
         AND e.category NOT IN ('location', 'browse')
         AND (e.is_hidden IS NULL OR e.is_hidden = 0)
         AND ${rowScope.sql}
       ORDER BY e.timestamp DESC
       LIMIT 500`,
      [searchBox.minLat, searchBox.maxLat, searchBox.minLng, searchBox.maxLng, ...rowScope.args]
    ),
    db.all<Omit<EventPhoto, 'url'> & { file_path?: string }>(
      `SELECT p.id, p.event_id, p.journal_date, p.file_path, p.original_name, p.mime_type, p.file_size,
              p.lat, p.lng, p.taken_at, p.caption,
              COALESCE(p.storage_type, 'local_upload') as storage_type,
              p.external_path, p.created_at, p.user_id, COALESCE(p.is_shared, 1) as is_shared
       FROM event_photos p
       JOIN timeline_events e ON p.event_id = e.id
       WHERE p.lat BETWEEN ? AND ?
         AND p.lng BETWEEN ? AND ?
         AND (p.user_id = ? OR COALESCE(p.is_shared, 1) = 1)
         AND ${rowScope.sql}
       ORDER BY COALESCE(p.taken_at, p.created_at) DESC
       LIMIT 500`,
      [searchBox.minLat, searchBox.maxLat, searchBox.minLng, searchBox.maxLng, scope.userId, ...rowScope.args]
    )
  ])

  // 2. 날짜별로 정교화(중복·연속 방문 병합, 경로점/이동 제외) 후 정확한 Haversine 반경 필터
  const rowsByDate = new Map<string, RawTimelineRow[]>()
  for (const row of rawLocationRows) {
    const list = rowsByDate.get(row.journal_date) || []
    list.push(row)
    rowsByDate.set(row.journal_date, list)
  }

  const refinedVisits: Array<ReturnType<typeof refineTimelineEvents>[number] & { _distanceMeters: number }> = []
  for (const dayRows of rowsByDate.values()) {
    const refined = refineTimelineEvents(dayRows)
    for (const ev of refined) {
      if (ev.is_path || ev.is_activity) continue
      if (typeof ev.lat !== 'number' || typeof ev.lng !== 'number') continue
      const dist = distanceMeters(lat, lng, ev.lat, ev.lng)
      if (dist <= radius) {
        refinedVisits.push({ ...ev, _distanceMeters: Math.round(dist) })
      }
    }
  }

  // 최신 방문 순 정렬
  refinedVisits.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))

  // 3. 기기/소유자 메타데이터, 사진, 연결된 메모/메시지/지출 첨부
  await Promise.all([
    attachDeviceMetaToEvents(db, refinedVisits),
    attachPhotosToEvents(db, refinedVisits, scope.userId)
  ])

  // 병합된 원본 노드 ID까지 포함해 연결된 메모·지출 조회 (본문 description 포함)
  const displayNodeOf = buildNodeAliasMap(refinedVisits)
  const allNodeIds = [...displayNodeOf.keys()]
  const linkedByVisitId = new Map<string, HereLinkedItem[]>()
  const linkedItemIdSet = new Set<string>()

  const CHUNK = 200
  for (let i = 0; i < allNodeIds.length; i += CHUNK) {
    const chunk = allNodeIds.slice(i, i + CHUNK)
    const rows = await db.all<{
      id: string
      journal_date: string
      source: string
      category: string
      timestamp: string
      title: string
      description: string | null
      amount: number | null
      metadata_json: string | null
      node_event_id: string
      node_link_source: string | null
    }>(
      `SELECT e.id, e.journal_date, e.source, e.category, e.timestamp,
              COALESCE(e.custom_title, e.title) as title,
              COALESCE(e.description, '') as description,
              e.amount, e.metadata_json, e.node_event_id, e.node_link_source
       FROM timeline_events e
       WHERE e.node_event_id IN (${chunk.map(() => '?').join(', ')})
         AND (e.is_hidden IS NULL OR e.is_hidden = 0)
         AND ${rowScope.sql}
       ORDER BY e.timestamp ASC`,
      [...chunk, ...rowScope.args]
    )

    for (const r of rows) {
      const displayId = displayNodeOf.get(r.node_event_id) || r.node_event_id
      const list = linkedByVisitId.get(displayId) || []
      linkedItemIdSet.add(r.id)
      list.push({
        id: r.id,
        journal_date: r.journal_date,
        source: r.source,
        category: r.category,
        timestamp: r.timestamp,
        title: r.title,
        description: r.description || '',
        amount: r.amount ?? null,
        metadata_json: r.metadata_json,
        node_link_source: r.node_link_source,
        visit_id: displayId
      })
      linkedByVisitId.set(displayId, list)
    }
  }

  // 4. 방문 목록 구성 + 사진 갤러리 통합 (방문 첨부 사진 + EXIF 인근 사진 중복 제거)
  const photoMap = new Map<string, HerePhotoRecord>()

  const visits: HereVisitRecord[] = refinedVisits.map((ev) => {
    const linked = (linkedByVisitId.get(ev.id) || []).map(item => ({
      ...item,
      visit_title: ev.display_title
    }))
    const photos = ev.photos || []
    for (const p of photos) {
      const pDist = (typeof p.lat === 'number' && typeof p.lng === 'number')
        ? Math.round(distanceMeters(lat, lng, p.lat, p.lng))
        : ev._distanceMeters
      photoMap.set(p.id, {
        ...p,
        visit_id: ev.id,
        visit_title: ev.display_title,
        distance_meters: pDist
      })
    }

    return {
      id: ev.id,
      journal_date: ev.journal_date,
      timestamp: ev.timestamp,
      end_time: parseEndTime(ev.metadata_json),
      source: ev.source,
      display_title: ev.display_title,
      description: ev.description || '',
      duration_minutes: ev.duration_minutes,
      distance_meters: ev._distanceMeters,
      lat: ev.lat as number,
      lng: ev.lng as number,
      user_id: ev.user_id,
      user_name: ev.user_name,
      user_image: ev.user_image,
      device_name: ev.device_name,
      device_color: ev.device_color,
      photos,
      linked_items: linked
    }
  })

  // EXIF 좌표가 반경 내에 있는 사진 추가 (방문 노드에 직접 붙지 않았거나 다른 노드에 붙은 사진 포함)
  for (const row of rawNearbyPhotoRows) {
    if (photoMap.has(row.id)) continue
    if (typeof row.lat !== 'number' || typeof row.lng !== 'number') continue
    const dist = distanceMeters(lat, lng, row.lat, row.lng)
    if (dist > radius) continue
    const { file_path: _omit, ...rest } = row
    photoMap.set(row.id, {
      ...rest,
      url: resolvePhotoClientUrl({ id: row.id }),
      visit_id: row.event_id,
      visit_title: null,
      distance_meters: Math.round(dist)
    })
  }

  const photos = Array.from(photoMap.values()).sort((a, b) =>
    String(b.taken_at || b.created_at || b.journal_date).localeCompare(String(a.taken_at || a.created_at || a.journal_date))
  )

  // 방문 노드에 이미 연결되지 않은 인근 메모·지출 항목
  const nearbyItems: HereLinkedItem[] = []
  for (const item of rawNearbyItemRows) {
    if (linkedItemIdSet.has(item.id)) continue
    const dist = distanceMeters(lat, lng, item.lat, item.lng)
    if (dist > radius) continue
    nearbyItems.push({
      id: item.id,
      journal_date: item.journal_date,
      source: item.source,
      category: item.category,
      timestamp: item.timestamp,
      title: item.title,
      description: item.description || '',
      amount: item.amount ?? null,
      metadata_json: item.metadata_json,
      node_link_source: item.node_link_source,
      visit_id: null,
      visit_title: null,
      distance_meters: Math.round(dist)
    })
  }

  // 5. 현재 장소 정보 추론 (location_cache 매칭 우선 → 없으면 방문 이력 중 최빈 장소명)
  const matchedCache = selectBestSavedLocation(
    cacheRows,
    lat,
    lng,
    false,
    scope.userId,
    scope.orgId ? [scope.orgId] : null
  )

  let place: HerePlaceInfo | null = null
  if (matchedCache) {
    place = {
      title: matchedCache.title,
      address: matchedCache.address || '',
      source: matchedCache.source,
      radius: matchedCache.radius,
      distanceMeters: Math.round(matchedCache.distanceMeters),
      fromCache: true
    }
  } else if (visits.length > 0) {
    const titleCounts = new Map<string, { count: number, latestDist: number }>()
    for (const v of visits) {
      const t = v.display_title.trim()
      if (!t) continue
      const prev = titleCounts.get(t)
      if (prev) {
        prev.count += 1
      } else {
        titleCounts.set(t, { count: 1, latestDist: v.distance_meters })
      }
    }
    const top = Array.from(titleCounts.entries()).sort((a, b) => b[1].count - a[1].count)[0]
    if (top) {
      place = {
        title: top[0],
        address: '',
        source: 'visit',
        distanceMeters: top[1].latestDist,
        fromCache: false
      }
    }
  }

  // 6. 통계 요약
  const uniqueDays = new Set(visits.map(v => v.journal_date)).size
  const totalDurationMinutes = visits.reduce((sum, v) => sum + (v.duration_minutes || 0), 0)
  const allLinked = [...visits.flatMap(v => v.linked_items), ...nearbyItems]
  const totalAmount = allLinked.reduce((sum, item) => sum + (typeof item.amount === 'number' && item.amount > 0 ? item.amount : 0), 0)
  const firstVisitAt = visits.length > 0 ? visits[visits.length - 1]!.timestamp : null
  const lastVisitAt = visits.length > 0 ? visits[0]!.timestamp : null

  return {
    query: { lat, lng, radius },
    place,
    stats: {
      totalVisits: visits.length,
      uniqueDays,
      totalDurationMinutes,
      totalPhotos: photos.length,
      totalLinkedItems: allLinked.length,
      totalAmount,
      firstVisitAt,
      lastVisitAt
    },
    visits,
    photos,
    nearbyItems
  }
})

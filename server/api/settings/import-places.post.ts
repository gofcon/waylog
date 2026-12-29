import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  findRadiusDuplicate,
  findRenamedGroupPlace,
  formatCoordKey,
  isSystemLocationCandidate,
  type SavedLocationCandidate
} from '../../utils/locationMatcher'
import { getPrimaryAdminUserId, resolveLocationActor, SYSTEM_LOCATION_SQL_EXPR } from '../../utils/security'
import { fetchPlacesFromMapUrl } from '../../utils/placeImport'
import { parsePlacesFile, type ImportedPlace } from '../../utils/placeImportParser'
import { readBodyWith } from '../../utils/validation'
import { importPlacesSchema } from '#shared/schemas/settings'

export default defineEventHandler(async (event) => {
  const { url: rawUrl, fileContent, fileName, groupName: requestedGroup, radius } = await readBodyWith(event, importPlacesSchema)

  const actor = await resolveLocationActor(event)
  // 네이버·구글 등 외부 지도 서비스에서 가져오는 공식 장소명은 모두 관리자(시스템 공용) 연동 데이터로 저장
  // (사용자가 UI에서 직접 수정·추가한 커스텀 항목만 개별 user_id로 분리 저장)
  const scopeLabel = '시스템 공용'

  const places: ImportedPlace[] = []
  let folderName = ''

  // 1. 파일 내용(JSON / GeoJSON / CSV) 파싱 (Google Takeout 등)
  if (fileContent) {
    try {
      places.push(...parsePlacesFile(fileContent))
    } catch (err: unknown) {
      throw createError({ statusCode: 400, statusMessage: `파일 파싱 오류: ${getErrorMessage(err)}` })
    }
  }

  // 2. 지도 공유 링크 파싱 (네이버 지도 & 구글 지도 - SSRF 방지 도메인 화이트리스트 적용)
  if (rawUrl) {
    try {
      const fromUrl = await fetchPlacesFromMapUrl(rawUrl)
      places.push(...fromUrl.places)
      folderName = fromUrl.folderName
    } catch (err: unknown) {
      throw createError({ statusCode: 400, statusMessage: `장소 링크 분석 실패: ${getErrorMessage(err)}` })
    }
  }

  if (places.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 장소 및 GPS 좌표를 추출하지 못했습니다. 링크나 파일을 확인해주세요.'
    })
  }

  // 묶음은 모든 사용자의 지도에 나오므로 관리자만 만듦
  // 이름을 적지 않아도 여러 곳이 든 지도 폴더는 폴더 이름으로 묶음
  const groupName = actor.isAdmin
    ? requestedGroup || (places.length > 1 ? folderName.trim().slice(0, 40) : '')
    : ''

  // 3. DB(location_cache)에 반경(radius) 기반 중복 검사 및 고속 배치 저장 (Vercel/Turso 타임아웃 방지)
  const db = await getDb()
  // 장소 등록은 누구나 가능하며 시스템 공용 장소(대표 관리자 소유)로 저장
  const targetUserId = await getPrimaryAdminUserId(db)

  // 임포트 대상 좌표의 바운딩 박스로 기존 저장 위치를 한 번에 조회
  let minLat = Infinity
  let maxLat = -Infinity
  let minLng = Infinity
  let maxLng = -Infinity
  for (const p of places) {
    if (p.lat < minLat) minLat = p.lat
    if (p.lat > maxLat) maxLat = p.lat
    if (p.lng < minLng) minLng = p.lng
    if (p.lng > maxLng) maxLng = p.lng
  }

  const pad = 0.012
  const poolArgs: SqlArg[] = [
    DEFAULT_LOCATION_RADIUS_METERS,
    minLat - pad,
    maxLat + pad,
    minLng - pad,
    maxLng + pad
  ]

  const existingPool: SavedLocationCandidate[] = Number.isFinite(minLat)
    ? await db.all<SavedLocationCandidate>(
        `
        SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
               COALESCE(lc.radius, ?) as radius, lc.user_id,
               UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn
        FROM location_cache lc
        LEFT JOIN user u ON lc.user_id = u.id
        WHERE lc.lat BETWEEN ? AND ? AND lc.lng BETWEEN ? AND ?
          AND ${SYSTEM_LOCATION_SQL_EXPR}
      `,
        poolArgs
      )
    : []

  if (groupName) {
    const members = await db.all<{ location_id: number }>('SELECT location_id FROM location_cache_groups WHERE group_name = ?', [groupName])
    const memberIds = new Set(members.map(m => Number(m.location_id)))
    for (const row of existingPool) row.groups = memberIds.has(Number(row.id)) ? [groupName] : []
  }

  const savedPlaces: Record<string, unknown>[] = []
  let newCount = 0
  let existingCount = 0
  let groupedCount = 0
  // 함께 실행해야 하는 문장끼리 묶음 (장소를 넣은 바로 다음에 last_insert_rowid() 로 묶음에 연결)
  const writes: { sql: string, args: SqlArg[] }[][] = []

  for (const p of places) {
    const coordKey = formatCoordKey(p.lat, p.lng, 5)
    // 완전 중복(동일 명칭이 반경/동일주소 내 존재)은 제외, 서로 다른 상호명은 인접/동일 건물이라도 각각 순번 id로 별도 저장
    const dup = findRadiusDuplicate(existingPool, p.lat, p.lng, {
      mode: 'namedPlace',
      title: p.title,
      address: p.address,
      radiusMeters: radius
    }) ?? (groupName ? findRenamedGroupPlace(existingPool, p.lat, p.lng, groupName) : null)

    if (dup) {
      existingCount++
      // 주소 보완은 관리자이거나 본인 소유 장소일 때만 (일반 사용자가 시스템 공용 장소를 수정하지 않도록)
      if (p.address && !dup.address && dup.id !== undefined && isSystemLocationCandidate(dup)) {
        writes.push([{
          sql: `UPDATE location_cache SET address = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND (address IS NULL OR address = '')`,
          args: [p.address, dup.id]
        }])
        dup.address = p.address
      }
      // 이미 있던 장소는 이름·반경을 그대로 두고 이 묶음에도 넣음 (다른 묶음은 유지)
      if (groupName && dup.id !== undefined && !dup.groups?.includes(groupName)) {
        groupedCount++
        writes.push([{
          sql: 'INSERT OR IGNORE INTO location_cache_groups (location_id, group_name) VALUES (?, ?)',
          args: [dup.id, groupName]
        }])
        dup.groups = [groupName]
      }
      savedPlaces.push({
        id: dup.id,
        coord_key: dup.coord_key || coordKey,
        lat: p.lat,
        lng: p.lng,
        title: dup.title,
        address: dup.address || p.address,
        source: p.source,
        is_new: false
      })
    } else {
      newCount++
      const insert = [{
        sql: `INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, user_id, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        args: [coordKey, p.lat, p.lng, p.title, p.address || '', p.source, radius, targetUserId]
      }]
      if (groupName) {
        insert.push({
          sql: 'INSERT INTO location_cache_groups (location_id, group_name, is_origin) VALUES (last_insert_rowid(), ?, 1)',
          args: [groupName]
        })
      }
      writes.push(insert)
      // 같은 임포트 묶음 내부 중복 방지를 위해 풀에도 즉시 추가
      existingPool.push({
        coord_key: coordKey,
        lat: p.lat,
        lng: p.lng,
        title: p.title,
        address: p.address || '',
        source: p.source,
        radius,
        user_id: targetUserId,
        groups: groupName ? [groupName] : []
      })
      savedPlaces.push({
        coord_key: coordKey,
        lat: p.lat,
        lng: p.lng,
        title: p.title,
        address: p.address,
        source: p.source,
        radius,
        is_new: true
      })
    }
  }

  // 100건 단위 write batch로 한 번에 커밋 (281건도 3번의 왕복으로 ~200ms 내 완료)
  const WRITE_CHUNK = 100
  for (let i = 0; i < writes.length; i += WRITE_CHUNK) {
    await db.batch(writes.slice(i, i + WRITE_CHUNK).flat())
  }

  clearMemoryCache()

  let message: string
  if (newCount === 0) {
    message = `[${scopeLabel}] 가져온 ${existingCount}개 장소가 이미 모두 등록되어 있습니다. (기존 데이터 유지)`
  } else if (existingCount === 0) {
    message = `[${scopeLabel}] 신규 장소 ${newCount}개가 성공적으로 등록되었습니다!`
  } else {
    message = `[${scopeLabel}] 신규 장소 ${newCount}개가 추가되었습니다. (기존 ${existingCount}개 등록 유지)`
  }

  if (groupedCount > 0) message += ` 이미 있던 ${groupedCount}개를 '${groupName}' 묶음에 넣었습니다.`

  return {
    success: true,
    message,
    groupName,
    folderName: folderName || fileName || '가져온 장소',
    totalCount: places.length,
    newCount,
    existingCount,
    places: savedPlaces
  }
})

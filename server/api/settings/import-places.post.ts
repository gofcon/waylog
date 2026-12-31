import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { findRadiusDuplicate, findRenamedGroupPlace, formatCoordKey } from '../../utils/locationMatcher'
import { ensureGroup, insertPlaceStatement, loadPlacesForDuplicateCheck, PRIVATE_ORG_ID, resolvePlaceOwnerId, touchGroupStatement, type PlaceRow } from '../../utils/placeStore'
import { writePlaceFileInBackground } from '../../utils/placeFileSync'
import { resolveLocationActor } from '../../utils/security'
import { fetchPlacesFromMapUrl } from '../../utils/placeImport'
import { parsePlacesFile, type ImportedPlace } from '../../utils/placeImportParser'
import { readBodyWith } from '../../utils/validation'
import { importPlacesSchema } from '#shared/schemas/settings'

export default defineEventHandler(async (event) => {
  const { url: rawUrl, fileContent, fileName, groupName: requestedGroup, radius } = await readBodyWith(event, importPlacesSchema)

  const actor = await resolveLocationActor(event)
  // 관리자가 가져오면 시스템 공용, 일반 계정이 가져오면 내 장소와 내 그룹
  const scopeLabel = actor.isAdmin ? '시스템 공용' : '내 장소'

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

  // 이름을 적지 않아도 여러 곳이 든 지도 폴더는 폴더 이름으로 묶음
  const groupName = requestedGroup || (places.length > 1 ? folderName.trim().slice(0, 40) : '')

  // 3. DB(location_cache)에 반경(radius) 기반 중복 검사 및 고속 배치 저장 (Vercel/Turso 타임아웃 방지)
  const db = await getDb()
  const targetUserId = await resolvePlaceOwnerId(db, actor)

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
  const existingPool: Array<Omit<PlaceRow, 'id'> & { id?: number }> = await loadPlacesForDuplicateCheck(db, actor.userId, {
    minLat: minLat - pad,
    maxLat: maxLat + pad,
    minLng: minLng - pad,
    maxLng: maxLng + pad
  })

  const group = groupName ? await ensureGroup(db, targetUserId, groupName) : null
  if (group) {
    const members = await db.all<{ location_id: number }>('SELECT location_id FROM place_group_items WHERE group_id = ?', [group.id])
    const memberIds = new Set(members.map(m => Number(m.location_id)))
    for (const row of existingPool) row.groups = memberIds.has(Number(row.id)) ? [groupName] : []
  }

  const now = Date.now()
  const savedPlaces: Record<string, unknown>[] = []
  let newCount = 0
  let existingCount = 0
  let groupedCount = 0
  // 함께 실행해야 하는 문장끼리 묶음 (장소를 넣은 바로 다음에 last_insert_rowid() 로 그룹에 연결)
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
      // 주소 보완은 주인이 나(관리자면 시스템 공용)인 장소만. 사용자가 고친 것이 아니라 edited_at 은 그대로 둠
      if (p.address && !dup.address && dup.id !== undefined && dup.user_id === targetUserId) {
        writes.push([{
          sql: `UPDATE location_cache SET address = ?, updated_at = ? WHERE id = ? AND (address IS NULL OR address = '')`,
          args: [p.address, now, dup.id]
        }])
        dup.address = p.address
      }
      // 이미 있던 장소는 이름·반경을 그대로 두고 이 그룹에도 넣음 (다른 그룹은 유지)
      if (group && dup.id !== undefined && !dup.groups?.includes(groupName)) {
        groupedCount++
        writes.push([{
          sql: 'INSERT OR IGNORE INTO place_group_items (location_id, group_id) VALUES (?, ?)',
          args: [dup.id, group.id]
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
      const insert = [insertPlaceStatement({
        userId: targetUserId,
        coordKey,
        lat: p.lat,
        lng: p.lng,
        title: p.title,
        address: p.address || '',
        source: p.source,
        radius
      }, now)]
      if (group) {
        insert.push({
          sql: 'INSERT INTO place_group_items (location_id, group_id, is_origin) VALUES (last_insert_rowid(), ?, 1)',
          args: [group.id]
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
        uid: null,
        base_uid: null,
        organization_id: PRIVATE_ORG_ID,
        created_at: now,
        updated_at: now,
        edited_at: now,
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

  if (group && (newCount > 0 || groupedCount > 0)) writes.push([touchGroupStatement(group.id, now)])

  // 100건 단위 write batch로 한 번에 커밋 (281건도 3번의 왕복으로 ~200ms 내 완료)
  const WRITE_CHUNK = 100
  for (let i = 0; i < writes.length; i += WRITE_CHUNK) {
    await db.batch(writes.slice(i, i + WRITE_CHUNK).flat())
  }

  clearMemoryCache()
  await writePlaceFileInBackground(db, actor)

  let message: string
  if (newCount === 0) {
    message = `[${scopeLabel}] 가져온 ${existingCount}개 장소가 이미 모두 등록되어 있습니다. (기존 데이터 유지)`
  } else if (existingCount === 0) {
    message = `[${scopeLabel}] 신규 장소 ${newCount}개가 성공적으로 등록되었습니다!`
  } else {
    message = `[${scopeLabel}] 신규 장소 ${newCount}개가 추가되었습니다. (기존 ${existingCount}개 등록 유지)`
  }

  if (groupedCount > 0) message += ` 이미 있던 ${groupedCount}개를 '${groupName}' 그룹에 넣었습니다.`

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

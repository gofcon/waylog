import { isTraceEventSql } from '../../utils/dataScopeRules'
import { sourceListSql, VISIT_SOURCES } from '#shared/utils/eventSources'

const MOVEMENT_TITLES = new Set([
  '차량 이동',
  '도보 이동',
  '오토바이 이동',
  '자전거 이동',
  '달리기',
  '버스 이동',
  '지하철 이동',
  '기차 이동',
  '비행기 이동',
  '정지',
  '이동',
  '도보'
])

export default defineEventHandler(async (event) => {
  const db = await getDb()

  // 카카오 API 키 가져오기 (.env 우선, DB fallback) 및 현재 로그인 사용자 확인
  const kakaoApiKey = await getKakaoApiKey()
  const session = await requireAuthSession(event)
  const currentUserId = session.user.id

  // 위치 좌표가 있는 방문 기록 조회
  const events = await db.all<{
    id: string
    source: string
    category: string
    lat: number
    lng: number
    title: string
    description: string
    metadata_json: string | null
  }>(`
    SELECT id, source, category, lat, lng, title, description, metadata_json
    FROM timeline_events
    WHERE source IN ${sourceListSql(VISIT_SOURCES)}
      AND lat IS NOT NULL
      AND lng IS NOT NULL
      AND lat != 0
      AND lng != 0
      AND user_id = ?
      AND (place_link IS NULL OR place_link != 'manual')
      AND NOT ${isTraceEventSql('timeline_events')}
  `, [currentUserId])

  if (events.length === 0) {
    return {
      success: true,
      updatedCount: 0,
      skippedActivitiesCount: 0,
      message: '변환할 위치 이벤트가 없습니다.'
    }
  }

  // 이동(Activity) 및 단순 경로(Path) 노드는 제외하고 실제 방문(Visit) 노드만 선별
  const uniqueCoords = new Map<string, { lat: number, lng: number, userId: string, eventIds: string[] }>()
  let skippedActivitiesCount = 0

  for (const ev of events) {
    let meta: { activityType?: unknown, pathCount?: unknown, placeId?: unknown, semanticType?: unknown } = {}
    if (ev.metadata_json) {
      try {
        meta = JSON.parse(ev.metadata_json)
      } catch {
        meta = {}
      }
    }

    const isActivity = Boolean(meta.activityType)
    const isPath = Boolean(meta.pathCount)
    const isFallbackMovement
      = !meta.placeId
        && !meta.semanticType
        && MOVEMENT_TITLES.has((ev.title || '').trim())

    if (ev.category !== 'location' || isActivity || isPath || isFallbackMovement) {
      skippedActivitiesCount++
      continue
    }

    const key = `${ev.lat.toFixed(4)},${ev.lng.toFixed(4)}`
    if (!uniqueCoords.has(key)) {
      uniqueCoords.set(key, { lat: ev.lat, lng: ev.lng, userId: currentUserId, eventIds: [] })
    }
    uniqueCoords.get(key)!.eventIds.push(ev.id)
  }

  if (uniqueCoords.size === 0) {
    return {
      success: true,
      updatedCount: 0,
      skippedActivitiesCount,
      message: `변환할 방문 장소 이벤트가 없습니다. (이동/경로 ${skippedActivitiesCount}건 보호됨)`
    }
  }

  const pendingUpdates: { placeUid: string | null, title: string, address: string, eventIds: string[] }[] = []
  let dbCachedCount = 0
  let newApiCount = 0

  // 순차적으로 지오코딩 수행 (사용자별 개인 커스텀 > 시스템 DB 캐시 우선 조회, 외부 호출 완료 후 일괄 커밋)
  for (const [, item] of uniqueCoords.entries()) {
    try {
      const geo = await reverseGeocode(item.lat, item.lng, kakaoApiKey, item.userId)
      if (geo && geo.title) {
        if (geo.fromCache) {
          dbCachedCount++
        } else {
          newApiCount++
        }
        pendingUpdates.push({
          placeUid: geo.placeUid || null,
          title: geo.title,
          address: geo.address,
          eventIds: item.eventIds
        })
      }
      // 캐시 미적중 & 카카오 키가 없을 때만 OSM 매너 딜레이
      if (!geo?.fromCache && !kakaoApiKey) {
        await new Promise(r => setTimeout(r, 200))
      }
    } catch (err: unknown) {
      console.warn(`좌표 변환 실패 (${item.lat}, ${item.lng}):`, getErrorMessage(err))
    }
  }

  let updatedCount = 0
  await db.transaction(async (tx) => {
    for (const batch of pendingUpdates) {
      for (const id of batch.eventIds) {
        await tx.run('UPDATE timeline_events SET title = ?, description = ?, place_uid = ?, place_link = ? WHERE id = ?', [
          batch.title,
          batch.address,
          batch.placeUid,
          batch.placeUid ? 'auto' : null,
          id
        ])
        updatedCount++
      }
    }
  })

  return {
    success: true,
    updatedCount,
    skippedActivitiesCount,
    uniquePlacesCount: uniqueCoords.size,
    dbCachedCount,
    newApiCount,
    usedProvider: kakaoApiKey ? 'Kakao Local API' : 'OpenStreetMap (Nominatim)',
    message: `장소명 일괄 반영 완료 (방문지 ${uniqueCoords.size}곳, 이동노드 ${skippedActivitiesCount}건 보호): 저장된 위치 ${dbCachedCount}곳, 신규 API ${newApiCount}곳 (총 ${updatedCount}개 이벤트 갱신)`
  }
})

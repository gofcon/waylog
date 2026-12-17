import type { TimelineEvent } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { reverseGeocode } from '../../utils/geocoding'
import { requireModifiableEvent, resolveDataScope } from '../../utils/dataScope'
import { resolveJournalOwner, updateJournalContent } from '../../utils/journalStore'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const { id, lat, lng } = body || {}

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '이벤트 ID(id)가 필요합니다.' })
  }

  const numLat = typeof lat === 'number' ? lat : parseFloat(lat)
  const numLng = typeof lng === 'number' ? lng : parseFloat(lng)

  if (isNaN(numLat) || isNaN(numLng)) {
    throw createError({ statusCode: 400, statusMessage: '유효한 위도(lat)와 경도(lng) 좌표가 필요합니다.' })
  }

  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])

  // 1. 기존 이벤트 확인 + 수정 권한 검사
  const existing = await requireModifiableEvent<TimelineEvent>(db, scope, String(id))

  // 2. 카카오 API 키 조회 (.env 우선) 및 사용자 컨텍스트 확인
  const kakaoApiKey = await getKakaoApiKey()
  const actorUserId = existing.user_id || scope.userId

  // 3. 역지오코딩 수행 (새 좌표의 장소명 및 도로명/지번 주소 변환 - 개인 커스텀 우선)
  let geoResult
  try {
    geoResult = await reverseGeocode(numLat, numLng, kakaoApiKey, actorUserId)
  } catch (err: unknown) {
    console.warn('[update-location] 지오코딩 실패 fallback 적용:', getErrorMessage(err))
    geoResult = {
      title: existing.title || '방문 장소',
      address: `좌표 (${numLat.toFixed(5)}, ${numLng.toFixed(5)})`,
      source: 'fallback'
    }
  }

  const newTitle = geoResult.title || existing.title
  const newAddress = geoResult.address || existing.description || ''

  // 4. timeline_events 테이블 좌표 및 장소 정보 갱신
  await db.run(
    `
    UPDATE timeline_events
    SET lat = ?, lng = ?, title = ?, description = ?
    WHERE id = ?
  `,
    [numLat, numLng, newTitle, newAddress, id]
  )

  // 5. 해당 날짜 일기 본문에 이전 장소명이 기록되어 있다면 새 장소명으로 동기화 치환
  if (existing.title && existing.title !== newTitle) {
    try {
      // 본인 일기만 동기화 (다른 구성원 일기는 수정하지 않음)
      const owner = await resolveJournalOwner(db, scope.userId)
      const oldTitle = existing.title
      await updateJournalContent(db, owner, existing.journal_date, content =>
        content.includes(oldTitle) ? content.split(oldTitle).join(newTitle) : null
      )
    } catch (jErr: unknown) {
      console.warn('[update-location] 일기 본문 장소명 동기화 중 오류:', getErrorMessage(jErr))
    }
  }

  return {
    success: true,
    event: {
      id: existing.id,
      journal_date: existing.journal_date,
      timestamp: existing.timestamp,
      lat: numLat,
      lng: numLng,
      title: newTitle,
      description: newAddress,
      source: geoResult.source
    },
    message: `위치가 [${newTitle}]로 업데이트되었습니다.`
  }
})

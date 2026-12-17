import { requirePhotoAccess, requireViewableEvent, resolveDataScope } from '../../utils/dataScope'
import { getDb } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '사진 ID가 필요합니다.' })
  }

  const body = (await readBody(event).catch(() => ({}))) || {}
  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])

  const existing = await requirePhotoAccess(
    db,
    scope,
    await db.get<{ id: string, event_id: string, journal_date: string, caption: string, user_id: string | null, is_shared: number | null }>('SELECT * FROM event_photos WHERE id = ?', [id]),
    'modify'
  )

  const nextCaption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 300) : existing.caption
  let nextEventId = existing.event_id
  let nextDate = existing.journal_date

  if (typeof body.eventId === 'string' && body.eventId.trim() && body.eventId.trim() !== existing.event_id) {
    // 이동 대상 이벤트는 조회 가능한 기록이어야 함 (본인 사진을 공유된 방문 기록에 붙이는 경우 포함)
    const targetEv = await requireViewableEvent<{ id: string, journal_date: string }>(db, scope, body.eventId.trim())
    nextEventId = targetEv.id
    nextDate = targetEv.journal_date
  }

  // 공유 여부 (사진 기본값: 공유)
  const nextShared = typeof body.isShared === 'boolean' ? (body.isShared ? 1 : 0) : (existing.is_shared ?? 1)

  // 레거시(소유자 미지정) 사진을 수정하면 수정한 본인 소유로 기록
  await db.run(
    `UPDATE event_photos SET caption = ?, event_id = ?, journal_date = ?, is_shared = ?, user_id = COALESCE(user_id, ?) WHERE id = ?`,
    [nextCaption, nextEventId, nextDate, nextShared, scope.userId, id]
  )

  return {
    success: true,
    id,
    event_id: nextEventId,
    journal_date: nextDate,
    caption: nextCaption,
    is_shared: nextShared,
    message: '사진 정보가 수정되었습니다.'
  }
})

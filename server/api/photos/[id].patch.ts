import { requirePhotoAccess, requireViewableEvent, resolveDataScope } from '../../utils/dataScope'
import { getDb } from '../../utils/db'
import { markPhotosManual } from '../../utils/photoStorage'
import { syncPlaceJournal } from '../../utils/placeJournalSync'
import { updatePhotoSchema } from '#shared/schemas/photos'
import { readBodyWith } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '사진 ID가 필요합니다.' })
  }

  const body = await readBodyWith(event, updatePhotoSchema)
  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])

  const existing = await requirePhotoAccess(
    db,
    scope,
    await db.get<{ id: string, event_id: string | null, journal_date: string, file_path: string, caption: string, user_id: string | null, is_shared: number | null }>('SELECT * FROM event_photos WHERE id = ?', [id]),
    'modify'
  )

  const nextCaption = body.caption ?? existing.caption
  let nextEventId = existing.event_id
  let nextDate = existing.journal_date

  if (body.eventId === null) {
    nextEventId = null
  } else if (body.eventId && body.eventId !== existing.event_id) {
    // 이동 대상 이벤트는 조회 가능한 기록이어야 함 (본인 사진을 공유된 방문 기록에 붙이는 경우 포함)
    const targetEv = await requireViewableEvent<{ id: string, journal_date: string }>(db, scope, body.eventId)
    nextEventId = targetEv.id
    nextDate = targetEv.journal_date
  }

  // 공유 여부 (사진 기본값: 공유)
  const nextShared = body.isShared !== undefined ? (body.isShared ? 1 : 0) : (existing.is_shared ?? 1)

  // 레거시(소유자 미지정) 사진을 수정하면 수정한 본인 소유로 기록
  await db.run(
    `UPDATE event_photos SET caption = ?, event_id = ?, journal_date = ?, is_shared = ?, user_id = COALESCE(user_id, ?) WHERE id = ?`,
    [nextCaption, nextEventId, nextDate, nextShared, scope.userId, id]
  )

  if (nextEventId !== existing.event_id) {
    if (existing.file_path) await markPhotosManual(db, scope.userId, [existing.file_path])
    await syncPlaceJournal(db, scope, [existing.journal_date, nextDate], { photoIds: [id] })
  }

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

import { randomUUID } from 'node:crypto'
import { getDb } from '../../utils/db'
import { insertPhotoStatement, resolvePhotoClientUrl } from '../../utils/photoStorage'
import { syncPlaceJournal } from '../../utils/placeJournalSync'
import { requireViewableEvent, resolveDataScope } from '../../utils/dataScope'
import { assertWritableStorage, getUserStorage } from '../../utils/userStorage'
import { readBodyWith } from '../../utils/validation'
import { normalizeKstTimestamp } from '#shared/utils/date'
import { completePhotosSchema } from '#shared/schemas/photos'

interface CompletePhotoItem {
  photoId?: string
  objectKey: string
  fileName: string
  mimeType: string
  fileSize?: number
  lat?: number | null
  lng?: number | null
  takenAt?: string | null
  caption?: string
}

export default defineEventHandler(async (event) => {
  const body = await readBodyWith(event, completePhotosSchema)
  const items: CompletePhotoItem[] = body.items
  const directEventId = body.eventId

  const [db, scope] = await Promise.all([
    getDb(),
    resolveDataScope(event)
  ])

  interface DirectTargetEvent {
    id: string
    journal_date: string
    title: string
    custom_title?: string | null
    lat?: number | null
    lng?: number | null
  }
  let directEvent: DirectTargetEvent | null = null

  if (directEventId) {
    // 직접 지정한 이벤트는 수정 권한이 있어야 첨부 가능
    directEvent = await requireViewableEvent<DirectTargetEvent>(db, scope, directEventId)
  }

  // presign 으로 내 저장소 사진 폴더에 올린 파일만 등록
  const storage = await getUserStorage(db, scope.userId)
  if (!storage) {
    throw createError({ statusCode: 409, statusMessage: '개인 저장소가 등록되지 않았습니다.' })
  }
  assertWritableStorage(storage)
  const photosFolder = storage.folders.photos

  const attached: Record<string, unknown>[] = []
  const attachedIds: string[] = []
  const unmatched: Record<string, unknown>[] = []

  for (const item of items) {
    const objectKey = String(item.objectKey || '').trim()
    if (!objectKey || !objectKey.startsWith(photosFolder) || objectKey.includes('..')) {
      continue
    }

    const photoId = item.photoId && /^[a-zA-Z0-9_-]{8,64}$/.test(item.photoId) ? item.photoId : randomUUID()
    const fileName = String(item.fileName || 'photo.jpg').slice(0, 255)
    const mimeType = String(item.mimeType || 'image/jpeg').slice(0, 80)
    const fileSize = Math.max(0, Math.round(Number(item.fileSize) || 0))
    const lat = typeof item.lat === 'number' && Number.isFinite(item.lat) ? item.lat : null
    const lng = typeof item.lng === 'number' && Number.isFinite(item.lng) ? item.lng : null
    const takenAt = normalizeKstTimestamp(item.takenAt)
    const caption = typeof item.caption === 'string' ? item.caption.trim().slice(0, 300) : ''

    if (directEvent) {
      const finalLat = lat ?? directEvent.lat ?? null
      const finalLng = lng ?? directEvent.lng ?? null

      const row = insertPhotoStatement({
        id: photoId,
        userId: scope.userId,
        eventId: directEvent.id,
        journalDate: directEvent.journal_date,
        filePath: objectKey,
        originalName: fileName,
        mimeType: mimeType,
        fileSize: fileSize,
        lat: finalLat,
        lng: finalLng,
        takenAt,
        caption,
        storageType: 's3'
      }, { replace: true })
      await db.run(row.sql, row.args)
      attachedIds.push(photoId)

      attached.push({
        fileName,
        eventId: directEvent.id,
        eventTitle: directEvent.custom_title || directEvent.title,
        journalDate: directEvent.journal_date,
        photo: {
          id: photoId,
          event_id: directEvent.id,
          journal_date: directEvent.journal_date,
          url: resolvePhotoClientUrl({ id: photoId }),
          original_name: fileName,
          mime_type: mimeType,
          file_size: fileSize,
          lat: finalLat,
          lng: finalLng,
          taken_at: takenAt,
          caption,
          storage_type: 's3'
        }
      })
      continue
    }

    // 장소를 정하지 않은 사진은 저장소에만 두고, 사용자가 고른 장소로 다시 호출됨
    unmatched.push({ photoId, objectKey, fileName, mimeType, fileSize, lat, lng, takenAt, hasGps: lat !== null && lng !== null })
  }

  if (directEvent) await syncPlaceJournal(db, scope, [directEvent.journal_date], { photoIds: attachedIds })

  return {
    success: true,
    attachedCount: attached.length,
    unmatchedCount: unmatched.length,
    errorCount: 0,
    attached,
    unmatched,
    errors: [],
    message: directEvent
      ? `${attached.length}장의 사진이 "${directEvent.custom_title || directEvent.title}"에 첨부되었습니다.`
      : `${unmatched.length}장을 올렸습니다. 붙일 장소를 골라 주세요.`
  }
})

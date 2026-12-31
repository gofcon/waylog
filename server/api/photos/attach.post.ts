import { randomUUID } from 'node:crypto'
import { getDb } from '../../utils/db'
import { requireViewableEvent, resolveDataScope } from '../../utils/dataScope'
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from '../../utils/exifParser'
import { insertPhotoStatement, markPhotosManual } from '../../utils/photoStorage'
import { syncPlaceJournal } from '../../utils/placeJournalSync'
import { getS3ObjectRangeWithMeta } from '../../utils/s3Client'
import { requireUserStorage } from '../../utils/userStorage'
import { readBodyWith } from '../../utils/validation'
import { normalizeKstTimestamp, toKstIso } from '#shared/utils/date'
import { attachPhotosSchema } from '#shared/schemas/photos'
import { isOwnedByFolderKind } from '#shared/utils/storageFolders'

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif)$/i
const HEADER_RANGE_BYTES = 131072
const FETCH_CONCURRENCY = 6

interface TargetEvent {
  id: string
  journal_date: string
  title: string
  custom_title?: string | null
  lat?: number | null
  lng?: number | null
}

/** 내 저장소의 사진을 사용자가 고른 장소에 붙임. 원본 파일은 그대로 두고 연결만 만듦 */
export default defineEventHandler(async (event) => {
  const { eventId, keys } = await readBodyWith(event, attachPhotosSchema)
  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])
  const userId = scope.userId
  const target = await requireViewableEvent<TargetEvent>(db, scope, eventId)
  const storage = await requireUserStorage(db, userId)

  const linked = new Set((await db.all<{ file_path: string }>(
    `SELECT file_path FROM event_photos
     WHERE COALESCE(storage_type, 'local_upload') IN ('s3', 's3_ref') AND event_id IS NOT NULL AND user_id = ?`,
    [userId]
  )).map(r => r.file_path))
  const targets = [...new Set(keys)].filter(key =>
    storage.folderLists.photos.some(dir => key.startsWith(dir))
    && isOwnedByFolderKind(key, 'photos', storage.folderLists)
    && !key.includes('..')
    && IMAGE_EXT_RE.test(key)
    && !linked.has(key)
  )

  // 앞 128KB 만 읽어 촬영 시각 · 좌표를 얻음
  const photos: Parameters<typeof insertPhotoStatement>[0][] = []
  let failedCount = 0
  for (let i = 0; i < targets.length; i += FETCH_CONCURRENCY) {
    await Promise.all(targets.slice(i, i + FETCH_CONCURRENCY).map(async (key) => {
      try {
        const { buffer, totalSize, lastModified } = await getS3ObjectRangeWithMeta(storage.s3, key, HEADER_RANGE_BYTES)
        const detected = detectImageMimeFromMagicBytes(buffer)
        if (!detected) throw new Error('이미지 형식이 아닙니다')
        const exif = detected.mime === 'image/jpeg' ? extractExifFromJpeg(buffer) : { lat: null, lng: null, takenAt: null }
        const modifiedMs = lastModified ? Date.parse(lastModified) : NaN
        photos.push({
          id: randomUUID(),
          userId,
          eventId: target.id,
          journalDate: target.journal_date,
          filePath: key,
          originalName: (key.split('/').pop() || 'photo.jpg').slice(0, 255),
          mimeType: detected.mime,
          fileSize: totalSize,
          lat: exif.lat ?? target.lat ?? null,
          lng: exif.lng ?? target.lng ?? null,
          takenAt: normalizeKstTimestamp(exif.takenAt) || (Number.isFinite(modifiedMs) ? toKstIso(modifiedMs) : null),
          storageType: 's3_ref',
          externalPath: `s3://${storage.s3.bucket}/${key}`
        })
      } catch (err: unknown) {
        failedCount++
        console.warn(`[photo attach] ${key} 읽기 실패:`, getErrorMessage(err))
      }
    }))
  }

  if (photos.length > 0) {
    const paths = photos.map(p => p.filePath)
    // 떨어져 있던 같은 사진은 id 를 그대로 두고 옮김 (일기 본문이 그 id 로 사진을 보여 줌)
    const loose = new Map<string, string>()
    for (let i = 0; i < paths.length; i += 400) {
      const chunk = paths.slice(i, i + 400)
      const rows = await db.all<{ id: string, file_path: string }>(
        `SELECT id, file_path FROM event_photos WHERE user_id = ? AND event_id IS NULL AND file_path IN (${chunk.map(() => '?').join(',')})`,
        [userId, ...chunk]
      )
      for (const row of rows) loose.set(row.file_path, row.id)
    }
    await db.batch(photos.map(photo => loose.has(photo.filePath)
      ? {
          sql: 'UPDATE event_photos SET event_id = ?, journal_date = ? WHERE id = ?',
          args: [target.id, target.journal_date, loose.get(photo.filePath)!]
        }
      : insertPhotoStatement(photo)))
    await markPhotosManual(db, userId, paths)
    await syncPlaceJournal(db, scope, [target.journal_date], { photoIds: photos.map(photo => loose.get(photo.filePath) || photo.id) })
  }

  const name = target.custom_title || target.title
  return {
    success: true,
    newlyLinkedCount: photos.length,
    failedCount,
    message: photos.length > 0
      ? `"${name}"에 사진 ${photos.length}장을 붙였습니다.${failedCount ? ` 읽지 못한 사진 ${failedCount}장` : ''}`
      : failedCount ? `사진 ${failedCount}장을 읽지 못했습니다.` : '새로 붙일 사진이 없습니다.'
  }
})

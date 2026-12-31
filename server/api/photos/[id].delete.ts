import { requirePhotoAccess, resolveDataScope } from '../../utils/dataScope'
import { getDb } from '../../utils/db'
import { deleteStoredPhotoBacking, markPhotosManual } from '../../utils/photoStorage'
import { syncPlaceJournal } from '../../utils/placeJournalSync'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '사진 ID가 필요합니다.' })
  }

  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])
  const row = await requirePhotoAccess(
    db,
    scope,
    await db.get<{ id: string, event_id: string | null, journal_date: string, file_path: string, storage_type: string, user_id: string | null }>(
      'SELECT id, event_id, journal_date, file_path, COALESCE(storage_type, \'local_upload\') as storage_type, user_id FROM event_photos WHERE id = ?',
      [id]
    ),
    'modify'
  )

  await db.run('DELETE FROM event_photos WHERE id = ?', [id])
  // 앱의 동선에 있는 사진이라도 다시 붙지 않게 함
  if (row.file_path) await markPhotosManual(db, row.user_id || scope.userId, [row.file_path])
  await deleteStoredPhotoBacking(db, row.storage_type, row.file_path, row.user_id)
  if (row.event_id) await syncPlaceJournal(db, scope, [row.journal_date], { photoIds: [id] })

  return {
    success: true,
    storageType: row.storage_type,
    message:
      row.storage_type === 'external_ref'
        ? '외부 폴더 사진 연결이 해제되었습니다. (원본 파일은 그대로 유지됩니다)'
        : '사진이 삭제되었습니다.'
  }
})

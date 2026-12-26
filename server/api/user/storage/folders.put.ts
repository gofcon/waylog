import { userStorageFoldersSchema } from '#shared/schemas/storage'
import { formatStorageFolderList, parseStorageFolderList } from '#shared/utils/storageFolders'
import { apiError } from '../../../utils/apiError'
import { getDb } from '../../../utils/db'
import { getUserStorageRow } from '../../../utils/userStorage'
import { toUserStorageState } from '../../../utils/userStorageState'
import { readBodyWith } from '../../../utils/validation'

/** 개인 저장소의 분류별 폴더 매핑(track · timeline · photos · memos)만 명시적으로 저장 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBodyWith(event, userStorageFoldersSchema)
  const db = await getDb()
  const existing = await getUserStorageRow(db, session.user.id)
  if (!existing) {
    throw apiError(404, 'RECORD_NOT_FOUND', '등록된 개인 저장소가 없습니다.')
  }

  const normalizeField = (raw: string | undefined, fallback: string) =>
    raw === undefined ? fallback : formatStorageFolderList(parseStorageFolderList(raw))

  const trackFolder = normalizeField(body.trackFolder, existing.track_folder || '')
  const timelineFolder = normalizeField(body.timelineFolder, existing.timeline_folder)
  const photosFolder = normalizeField(body.photosFolder, existing.photos_folder)
  const memosFolder = normalizeField(body.memosFolder, existing.memos_folder)

  await db.run(
    `UPDATE user_storages
     SET track_folder = ?, timeline_folder = ?, photos_folder = ?, memos_folder = ?, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ?`,
    [trackFolder, timelineFolder, photosFolder, memosFolder, session.user.id]
  )

  return toUserStorageState(await getUserStorageRow(db, session.user.id))
})

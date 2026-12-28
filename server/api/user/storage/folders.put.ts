import { userStorageFoldersSchema } from '#shared/schemas/storage'
import { formatStorageFolderList, normalizeStorageFolder } from '#shared/utils/storageFolders'
import { apiError } from '../../../utils/apiError'
import { getDb } from '../../../utils/db'
import { getUserStorageRow } from '../../../utils/userStorage'
import { toUserStorageState } from '../../../utils/userStorageState'
import { readBodyWith } from '../../../utils/validation'

function normalizeFolderLines(raw: string | undefined, fallback: string, field: string, rootFolder: string): string {
  if (raw === undefined) return fallback
  const normRoot = normalizeStorageFolder(rootFolder) || ''
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const out: string[] = []
  for (const line of lines) {
    // 선행 './'는 상대 경로 표기로 허용
    const cleaned = line.replace(/^\.\/+/, '')
    const norm = normalizeStorageFolder(cleaned)
    if (norm === null) {
      throw apiError(400, 'INVALID_INPUT', '폴더 경로에 .. 또는 . 은 사용할 수 없습니다.', { field, message: 'invalid path' })
    }
    if (norm) {
      const relative = normRoot && norm.startsWith(normRoot) ? norm.slice(normRoot.length) : norm
      if (relative) out.push(relative)
    }
  }
  return formatStorageFolderList(out)
}

/** 개인 저장소의 분류별 폴더 매핑(track · timeline · photos · memos)만 명시적으로 저장 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBodyWith(event, userStorageFoldersSchema)
  const db = await getDb()
  const existing = await getUserStorageRow(db, session.user.id)
  if (!existing) {
    throw apiError(404, 'RECORD_NOT_FOUND', '등록된 개인 저장소가 없습니다.')
  }

  const root = existing.root_folder || ''
  const trackFolder = normalizeFolderLines(body.trackFolder, existing.track_folder || '', 'trackFolder', root)
  const timelineFolder = normalizeFolderLines(body.timelineFolder, existing.timeline_folder, 'timelineFolder', root)
  const photosFolder = normalizeFolderLines(body.photosFolder, existing.photos_folder, 'photosFolder', root)
  const memosFolder = normalizeFolderLines(body.memosFolder, existing.memos_folder, 'memosFolder', root)
  const draftsFolder = normalizeFolderLines(body.draftsFolder, existing.drafts_folder || '', 'draftsFolder', root)

  await db.run(
    `UPDATE user_storages
     SET track_folder = ?, timeline_folder = ?, photos_folder = ?, memos_folder = ?, drafts_folder = ?, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ?`,
    [trackFolder, timelineFolder, photosFolder, memosFolder, draftsFolder, session.user.id]
  )

  return toUserStorageState(await getUserStorageRow(db, session.user.id))
})

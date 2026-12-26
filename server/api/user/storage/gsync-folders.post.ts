import { formatStorageFolderList, normalizeStorageFolder, resolveFolderListsFromGsync, type GsyncFolderInfo } from '#shared/utils/storageFolders'
import { apiError } from '../../../utils/apiError'
import { getDb } from '../../../utils/db'
import { gsyncErrorCode, gsyncErrorMessage } from '../../../utils/gsyncLink'
import { openSecret } from '../../../utils/secretBox'
import { getUserStorageRow } from '../../../utils/userStorage'
import { toUserStorageState } from '../../../utils/userStorageState'

/**
 * 연결된 GSync 서버(GET /api/app-link)에서 최신 폴더 목록을 다시 불러온다.
 * - gsync_folders_json 캐시를 갱신하고, 아직 비어 있는 track_folder 등이 있으면 자동 매핑 후보도 반영
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  const existing = await getUserStorageRow(db, session.user.id)
  if (!existing?.gsync_url || !existing.gsync_token_enc) {
    throw apiError(400, 'INVALID_INPUT', 'GSync로 연결된 저장소가 아닙니다.')
  }
  const token = openSecret(existing.gsync_token_enc)
  if (!token) {
    throw apiError(401, 'UNAUTHORIZED', 'GSync 앱 토큰을 복호화할 수 없습니다. 다시 연결해 주세요.')
  }

  let link: { storage?: { basePath?: string | null }, folders?: GsyncFolderInfo[] | null }
  try {
    link = await $fetch(`${existing.gsync_url}/api/app-link`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000
    })
  } catch (err: unknown) {
    const code = gsyncErrorCode(err)
    throw createError({ statusCode: code === 'INVALID_TOKEN' ? 401 : 502, statusMessage: gsyncErrorMessage(code) })
  }

  const folders = Array.isArray(link?.folders) ? link.folders : []
  const rootFolder = normalizeStorageFolder(link?.storage?.basePath ?? existing.root_folder ?? '') ?? ''
  const resolved = resolveFolderListsFromGsync(folders, {
    track: existing.track_folder,
    timeline: existing.timeline_folder,
    photos: existing.photos_folder,
    memos: existing.memos_folder
  }, rootFolder)

  await db.run(
    `UPDATE user_storages
     SET root_folder = ?, track_folder = ?, timeline_folder = ?, photos_folder = ?, memos_folder = ?,
         gsync_folders_json = ?, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ?`,
    [
      rootFolder,
      formatStorageFolderList(resolved.track),
      formatStorageFolderList(resolved.timeline),
      formatStorageFolderList(resolved.photos),
      formatStorageFolderList(resolved.memos),
      JSON.stringify(folders),
      session.user.id
    ]
  )

  return {
    state: toUserStorageState(await getUserStorageRow(db, session.user.id)),
    folders
  }
})

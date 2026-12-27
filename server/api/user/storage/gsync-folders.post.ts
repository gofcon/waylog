import { formatStorageFolderList, normalizeStorageFolder, parseStorageFolderList, resolveFolderListsFromGsync, type GsyncFolderInfo } from '#shared/utils/storageFolders'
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

  // 사용자가 이미 명시적으로 지정한 폴더 매핑은 덮어쓰지 않고, 비어 있는 분류만 GSync 후보로 채움
  // (단, 예전 버전에서 track 경로가 timeline 에 중복 저장돼 있었다면 timeline 에서 자동 정리)
  const nextTrack = existing.track_folder?.trim() ? existing.track_folder : formatStorageFolderList(resolved.track)
  const trackSet = new Set(parseStorageFolderList(nextTrack))
  const existingTimelineCleaned = parseStorageFolderList(existing.timeline_folder).filter(p => !trackSet.has(p))
  const nextTimeline = existingTimelineCleaned.length
    ? formatStorageFolderList(existingTimelineCleaned)
    : formatStorageFolderList(resolved.timeline)
  const nextPhotos = existing.photos_folder?.trim() ? existing.photos_folder : formatStorageFolderList(resolved.photos)
  const nextMemos = existing.memos_folder?.trim() ? existing.memos_folder : formatStorageFolderList(resolved.memos)

  await db.run(
    `UPDATE user_storages
     SET root_folder = ?, track_folder = ?, timeline_folder = ?, photos_folder = ?, memos_folder = ?,
         gsync_folders_json = ?, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ?`,
    [
      rootFolder,
      nextTrack,
      nextTimeline,
      nextPhotos,
      nextMemos,
      JSON.stringify(folders),
      session.user.id
    ]
  )

  return {
    state: toUserStorageState(await getUserStorageRow(db, session.user.id)),
    folders
  }
})

import type { UserStorageCheckResult } from '#shared/types/domain'
import { isOwnedByFolderKind, type StorageFolderKind } from '#shared/utils/storageFolders'
import { getDb } from '../../../utils/db'
import { listS3Objects, type S3ListedObject } from '../../../utils/s3Client'
import { requireUserStorage } from '../../../utils/userStorage'

/** 등록한 저장소에 접속해 분류별 모든 폴더의 목록을 읽어 본다 (최장 경로 우선 적용) */
export default defineEventHandler(async (event): Promise<UserStorageCheckResult> => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  const storage = await requireUserStorage(db, session.user.id)

  const kinds: StorageFolderKind[] = storage.folderLists.track.length
    ? ['track', 'timeline', 'photos', 'memos']
    : ['timeline', 'photos', 'memos']
  const folders = await Promise.all(kinds.map(async (kind) => {
    const dirList = storage.folderLists[kind]
    const folderLabel = dirList.join(', ')
    try {
      const fileMap = new Map<string, { obj: S3ListedObject, baseDir: string }>()
      let truncated = false
      for (const dir of dirList) {
        const res = await listS3Objects(storage.s3, dir, { maxObjects: 1000 })
        if (res.truncated) truncated = true
        for (const obj of res.objects) {
          if (!obj.key.endsWith('/') && isOwnedByFolderKind(obj.key, kind, storage.folderLists)) {
            fileMap.set(obj.key, { obj, baseDir: dir })
          }
        }
      }
      const files = Array.from(fileMap.values())
      const latest = [...files]
        .sort((a, b) => String(b.obj.lastModified || '').localeCompare(String(a.obj.lastModified || '')))
        .slice(0, 3)
        .map(({ obj, baseDir }) => ({
          key: dirList.length > 1 ? obj.key : obj.key.slice(baseDir.length),
          size: obj.size,
          lastModified: obj.lastModified
        }))
      return { kind, folder: folderLabel, ok: true, count: files.length, truncated, latest }
    } catch (err: unknown) {
      return { kind, folder: folderLabel, ok: false, count: 0, truncated: false, latest: [], error: getErrorMessage(err).slice(0, 300) }
    }
  }))
  const ok = folders.every(f => f.ok)
  await db.run(
    'UPDATE user_storages SET last_checked_at = CURRENT_TIMESTAMP, last_error = ? WHERE user_id = ?',
    [ok ? null : (folders.find(f => !f.ok)?.error || 'error'), session.user.id]
  )
  return { ok, folders }
})

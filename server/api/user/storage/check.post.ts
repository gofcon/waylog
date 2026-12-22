import type { UserStorageCheckResult } from '#shared/types/domain'
import type { StorageFolderKind } from '#shared/utils/storageFolders'
import { getDb } from '../../../utils/db'
import { listS3Objects } from '../../../utils/s3Client'
import { requireUserStorage } from '../../../utils/userStorage'

/** 등록한 저장소에 접속해 폴더마다 목록을 읽어 본다 (파일 수 확인) */
export default defineEventHandler(async (event): Promise<UserStorageCheckResult> => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  const storage = await requireUserStorage(db, session.user.id)

  const kinds: StorageFolderKind[] = ['timeline', 'photos', 'memos']
  const folders = await Promise.all(kinds.map(async (kind) => {
    const folder = storage.folders[kind]
    try {
      const res = await listS3Objects(storage.s3, folder, { maxObjects: 1000 })
      const files = res.objects.filter(o => !o.key.endsWith('/'))
      const latest = [...files]
        .sort((a, b) => String(b.lastModified || '').localeCompare(String(a.lastModified || '')))
        .slice(0, 3)
        .map(o => ({ key: o.key.slice(folder.length), size: o.size, lastModified: o.lastModified }))
      return { kind, folder, ok: true, count: files.length, truncated: res.truncated, latest }
    } catch (err: unknown) {
      return { kind, folder, ok: false, count: 0, truncated: false, latest: [], error: getErrorMessage(err).slice(0, 300) }
    }
  }))
  const ok = folders.every(f => f.ok)
  await db.run(
    'UPDATE user_storages SET last_checked_at = CURRENT_TIMESTAMP, last_error = ? WHERE user_id = ?',
    [ok ? null : (folders.find(f => !f.ok)?.error || 'error'), session.user.id]
  )
  return { ok, folders }
})

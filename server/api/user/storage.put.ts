import { userStorageSchema } from '#shared/schemas/storage'
import { DEFAULT_STORAGE_FOLDERS, formatStorageFolderList, normalizeStorageEndpoint, normalizeStorageFolder } from '#shared/utils/storageFolders'
import { getDb } from '../../utils/db'
import { sealSecret } from '../../utils/secretBox'
import { getUserStorageRow } from '../../utils/userStorage'
import { toUserStorageState } from '../../utils/userStorageState'
import { readBodyWith } from '../../utils/validation'

function normalizeFolderLines(raw: string | undefined, fallback: string, rootFolder: string): string | null {
  const source = raw ?? fallback
  const normRoot = normalizeStorageFolder(rootFolder) || ''
  const lines = source.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const out: string[] = []
  for (const line of lines) {
    const cleaned = line.replace(/^\.\/+/, '')
    const norm = normalizeStorageFolder(cleaned)
    if (norm === null) return null
    if (norm) {
      const relative = normRoot && norm.startsWith(normRoot) ? norm.slice(normRoot.length) : norm
      if (relative) out.push(relative)
    }
  }
  return formatStorageFolderList(out)
}

/**
 * 내 개인 저장소 등록 · 수정
 * - Secret Access Key 를 비우면 저장된 값을 그대로 씀. 새로 넣으면 사용자의 읽기 · 쓰기 키로 봄 (read_only 해제)
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  setHeader(event, 'Cache-Control', 'no-store')
  const userId = session.user.id
  const db = await getDb()
  const existing = await getUserStorageRow(db, userId)

  const body = await readBodyWith(event, userStorageSchema)

  const endpoint = normalizeStorageEndpoint(body.endpoint)
  if (!endpoint) {
    throw createError({ statusCode: 400, statusMessage: '저장소 주소는 https:// 로 시작해야 합니다. (예: https://<계정 ID>.r2.cloudflarestorage.com)' })
  }

  const defaults = DEFAULT_STORAGE_FOLDERS

  const root = normalizeStorageFolder(body.rootFolder ?? defaults.root)
  if (root === null) {
    throw createError({ statusCode: 400, statusMessage: '루트 폴더 경로에 . 이나 .. 은 쓸 수 없습니다.' })
  }
  const folders = {
    root,
    track: normalizeFolderLines(body.trackFolder, defaults.track, root),
    timeline: normalizeFolderLines(body.timelineFolder, defaults.timeline, root),
    photos: normalizeFolderLines(body.photosFolder, defaults.photos, root),
    memos: normalizeFolderLines(body.memosFolder, defaults.memos, root),
    drafts: normalizeFolderLines(body.draftsFolder, defaults.drafts, root)
  }
  if (Object.values(folders).some(f => f === null)) {
    throw createError({ statusCode: 400, statusMessage: '폴더 경로에 . 이나 .. 은 쓸 수 없습니다.' })
  }

  const secret = body.secretAccessKey?.trim()
  if (!secret && !existing?.secret_enc) {
    throw createError({ statusCode: 400, statusMessage: 'Secret Access Key 를 입력해 주세요.' })
  }
  const secretEnc = secret ? sealSecret(secret) : existing!.secret_enc
  const readOnly = secret ? 0 : Number(existing?.read_only ?? 0)

  await db.run(
    `INSERT INTO user_storages (
       user_id, storage_provider, endpoint, bucket, region, access_key_id, secret_enc, read_only,
       root_folder, track_folder, timeline_folder, photos_folder, memos_folder, drafts_folder
     )
     VALUES (?, 'gtrace', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       storage_provider = excluded.storage_provider,
       endpoint = excluded.endpoint, bucket = excluded.bucket, region = excluded.region,
       access_key_id = excluded.access_key_id, secret_enc = excluded.secret_enc, read_only = excluded.read_only,
       root_folder = excluded.root_folder, track_folder = excluded.track_folder,
       timeline_folder = excluded.timeline_folder, photos_folder = excluded.photos_folder,
       memos_folder = excluded.memos_folder, drafts_folder = excluded.drafts_folder,
       last_error = NULL, updated_at = CURRENT_TIMESTAMP`,
    [
      userId, endpoint, body.bucket, body.region?.trim() || 'auto', body.accessKeyId, secretEnc, readOnly,
      folders.root, folders.track!, folders.timeline!, folders.photos!, folders.memos!, folders.drafts!
    ]
  )
  return toUserStorageState(await getUserStorageRow(db, userId))
})

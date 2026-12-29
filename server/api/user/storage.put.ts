import { userStorageKeySchema, userStorageSchema } from '#shared/schemas/storage'
import { DEFAULT_STORAGE_FOLDERS, GTRACE_DEFAULT_FOLDERS, formatStorageFolderList, normalizeStorageEndpoint, normalizeStorageFolder } from '#shared/utils/storageFolders'
import { apiError } from '../../utils/apiError'
import { getDb } from '../../utils/db'
import { sealSecret } from '../../utils/secretBox'
import { getUserStorageRow } from '../../utils/userStorage'
import { toUserStorageState } from '../../utils/userStorageState'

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
 * - endpoint 없이 accessKeyId/secretAccessKey 만 보낸 경우: 기존 연결의 Access Key 만 교체(쓰기 권한 열기)
 * - endpoint 포함 전체 입력: GTrace(R2/S3 직접 연결) 등 저장소 정보 · provider · 기본 폴더 등록/수정
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  setHeader(event, 'Cache-Control', 'no-store')
  const userId = session.user.id
  const db = await getDb()
  const existing = await getUserStorageRow(db, userId)

  const rawBody = await readBody<Record<string, unknown> | undefined>(event).catch(() => undefined)
  const isKeyOnlyUpdate = Boolean(existing && (!rawBody || !rawBody.endpoint))

  if (isKeyOnlyUpdate) {
    const keyResult = userStorageKeySchema.safeParse(rawBody ?? {})
    if (!keyResult.success) {
      const first = keyResult.error.issues[0]
      throw apiError(400, 'INVALID_INPUT', first?.message || 'Access Key 형식이 올바르지 않습니다.')
    }
    const keyBody = keyResult.data
    await db.run(
      `UPDATE user_storages
       SET access_key_id = ?, secret_enc = ?, read_only = 0, last_error = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ?`,
      [keyBody.accessKeyId, sealSecret(keyBody.secretAccessKey), userId]
    )
    return toUserStorageState(await getUserStorageRow(db, userId))
  }

  const parsed = userStorageSchema.safeParse(rawBody ?? {})
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    throw apiError(400, 'INVALID_INPUT', `입력값 오류${first?.path?.length ? ` (${first.path.join('.')})` : ''}: ${first?.message || '형식이 올바르지 않습니다.'}`)
  }
  const body = parsed.data
  const provider = body.provider === 'gtrace' ? 'gtrace' : 'gsync'

  const endpoint = normalizeStorageEndpoint(body.endpoint)
  if (!endpoint) {
    throw createError({ statusCode: 400, statusMessage: '저장소 주소는 https:// 로 시작해야 합니다. (예: https://<계정 ID>.r2.cloudflarestorage.com)' })
  }

  const defaults = provider === 'gtrace'
    ? GTRACE_DEFAULT_FOLDERS
    : { root: '', ...DEFAULT_STORAGE_FOLDERS, drafts: '' }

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
  const clearGsyncClause = provider === 'gtrace'
    ? ', gsync_url = NULL, gsync_link_id = NULL, gsync_token_enc = NULL, gsync_secret_enc = NULL, gsync_linked_at = NULL, gsync_folders_json = NULL'
    : ''

  await db.run(
    `INSERT INTO user_storages (
       user_id, storage_provider, endpoint, bucket, region, access_key_id, secret_enc, read_only,
       root_folder, track_folder, timeline_folder, photos_folder, memos_folder, drafts_folder
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       storage_provider = excluded.storage_provider,
       endpoint = excluded.endpoint, bucket = excluded.bucket, region = excluded.region,
       access_key_id = excluded.access_key_id, secret_enc = excluded.secret_enc, read_only = excluded.read_only,
       root_folder = excluded.root_folder, track_folder = excluded.track_folder,
       timeline_folder = excluded.timeline_folder, photos_folder = excluded.photos_folder,
       memos_folder = excluded.memos_folder, drafts_folder = excluded.drafts_folder${clearGsyncClause},
       last_error = NULL, updated_at = CURRENT_TIMESTAMP`,
    [
      userId, provider, endpoint, body.bucket, body.region?.trim() || 'auto', body.accessKeyId, secretEnc, readOnly,
      folders.root, folders.track!, folders.timeline!, folders.photos!, folders.memos!, folders.drafts!
    ]
  )
  return toUserStorageState(await getUserStorageRow(db, userId))
})

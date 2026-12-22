import { userStorageSchema } from '#shared/schemas/storage'
import { DEFAULT_STORAGE_FOLDERS, normalizeStorageEndpoint, normalizeStorageFolder } from '#shared/utils/storageFolders'
import { getDb } from '../../utils/db'
import { sealSecret } from '../../utils/secretBox'
import { getUserStorageRow } from '../../utils/userStorage'
import { toUserStorageState } from '../../utils/userStorageState'
import { readBodyWith } from '../../utils/validation'

/** 내 개인 저장소 등록 · 수정. 비밀 키는 암호화해 저장하고, 비우면 이전 값을 유지 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id
  const body = await readBodyWith(event, userStorageSchema)
  const db = await getDb()

  const endpoint = normalizeStorageEndpoint(body.endpoint)
  if (!endpoint) {
    throw createError({ statusCode: 400, statusMessage: '저장소 주소는 https:// 로 시작해야 합니다. (예: https://<계정 ID>.r2.cloudflarestorage.com)' })
  }
  const folders = {
    root: normalizeStorageFolder(body.rootFolder ?? ''),
    timeline: normalizeStorageFolder(body.timelineFolder ?? DEFAULT_STORAGE_FOLDERS.timeline),
    photos: normalizeStorageFolder(body.photosFolder ?? DEFAULT_STORAGE_FOLDERS.photos),
    memos: normalizeStorageFolder(body.memosFolder ?? DEFAULT_STORAGE_FOLDERS.memos)
  }
  if (Object.values(folders).some(f => f === null)) {
    throw createError({ statusCode: 400, statusMessage: '폴더 경로에 . 이나 .. 은 쓸 수 없습니다.' })
  }

  const existing = await getUserStorageRow(db, userId)
  if (existing?.gsync_url) {
    throw createError({ statusCode: 409, statusMessage: 'gsync 로 연결한 저장소는 여기서 바꿀 수 없습니다. gsync 에서 새 연결 코드로 다시 연결해 주세요.' })
  }
  const secret = body.secretAccessKey?.trim()
  if (!secret && !existing?.secret_enc) {
    throw createError({ statusCode: 400, statusMessage: 'Secret Access Key 를 입력해 주세요.' })
  }
  const secretEnc = secret ? sealSecret(secret) : existing!.secret_enc
  // 직접 넣은 키는 쓰기 가능으로 봄. 키를 그대로 두면 이전 값 유지
  const readOnly = secret ? 0 : Number(existing?.read_only ?? 0)

  await db.run(
    `INSERT INTO user_storages (user_id, endpoint, bucket, region, access_key_id, secret_enc, read_only, root_folder, timeline_folder, photos_folder, memos_folder)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       endpoint = excluded.endpoint, bucket = excluded.bucket, region = excluded.region,
       access_key_id = excluded.access_key_id, secret_enc = excluded.secret_enc, read_only = excluded.read_only,
       root_folder = excluded.root_folder, timeline_folder = excluded.timeline_folder, photos_folder = excluded.photos_folder, memos_folder = excluded.memos_folder,
       last_error = NULL, updated_at = CURRENT_TIMESTAMP`,
    [userId, endpoint, body.bucket, body.region?.trim() || 'auto', body.accessKeyId, secretEnc, readOnly, folders.root, folders.timeline, folders.photos, folders.memos]
  )
  return toUserStorageState(await getUserStorageRow(db, userId))
})

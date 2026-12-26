import { userStorageKeySchema, userStorageSchema } from '#shared/schemas/storage'
import { DEFAULT_STORAGE_FOLDERS, normalizeStorageEndpoint, normalizeStorageFolder } from '#shared/utils/storageFolders'
import { getDb } from '../../utils/db'
import { sealSecret } from '../../utils/secretBox'
import { getUserStorageRow } from '../../utils/userStorage'
import { toUserStorageState } from '../../utils/userStorageState'
import { readBodyWith } from '../../utils/validation'

/** 내 개인 저장소 등록 · 수정 (연결된 저장소의 Access Key 만 교체해 쓰기 권한 열기 지원) */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id
  const db = await getDb()
  const existing = await getUserStorageRow(db, userId)

  // 이미 저장소가 연결된 상태에서 Access Key 만 교체하는 요청
  if (existing) {
    const keyBody = await readBodyWith(event, userStorageKeySchema)
    await db.run(
      `UPDATE user_storages
       SET access_key_id = ?, secret_enc = ?, read_only = 0, last_error = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ?`,
      [keyBody.accessKeyId, sealSecret(keyBody.secretAccessKey), userId]
    )
    return toUserStorageState(await getUserStorageRow(db, userId))
  }

  const body = await readBodyWith(event, userStorageSchema)

  const endpoint = normalizeStorageEndpoint(body.endpoint)
  if (!endpoint) {
    throw createError({ statusCode: 400, statusMessage: '저장소 주소는 https:// 로 시작해야 합니다. (예: https://<계정 ID>.r2.cloudflarestorage.com)' })
  }
  const folders = {
    root: normalizeStorageFolder(body.rootFolder ?? ''),
    track: normalizeStorageFolder(body.trackFolder ?? DEFAULT_STORAGE_FOLDERS.track),
    timeline: normalizeStorageFolder(body.timelineFolder ?? DEFAULT_STORAGE_FOLDERS.timeline),
    photos: normalizeStorageFolder(body.photosFolder ?? DEFAULT_STORAGE_FOLDERS.photos),
    memos: normalizeStorageFolder(body.memosFolder ?? DEFAULT_STORAGE_FOLDERS.memos)
  }
  if (Object.values(folders).some(f => f === null)) {
    throw createError({ statusCode: 400, statusMessage: '폴더 경로에 . 이나 .. 은 쓸 수 없습니다.' })
  }

  const secret = body.secretAccessKey?.trim()
  if (!secret && !existing?.secret_enc) {
    throw createError({ statusCode: 400, statusMessage: 'Secret Access Key 를 입력해 주세요.' })
  }
  const secretEnc = secret ? sealSecret(secret) : existing!.secret_enc
  // 직접 넣은 키는 쓰기 가능으로 봄. 키를 그대로 두면 이전 값 유지
  const readOnly = secret ? 0 : Number(existing?.read_only ?? 0)

  await db.run(
    `INSERT INTO user_storages (user_id, endpoint, bucket, region, access_key_id, secret_enc, read_only, root_folder, track_folder, timeline_folder, photos_folder, memos_folder)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       endpoint = excluded.endpoint, bucket = excluded.bucket, region = excluded.region,
       access_key_id = excluded.access_key_id, secret_enc = excluded.secret_enc, read_only = excluded.read_only,
       root_folder = excluded.root_folder, track_folder = excluded.track_folder, timeline_folder = excluded.timeline_folder, photos_folder = excluded.photos_folder, memos_folder = excluded.memos_folder,
       last_error = NULL, updated_at = CURRENT_TIMESTAMP`,
    [userId, endpoint, body.bucket, body.region?.trim() || 'auto', body.accessKeyId, secretEnc, readOnly, folders.root, folders.track, folders.timeline, folders.photos, folders.memos]
  )
  return toUserStorageState(await getUserStorageRow(db, userId))
})

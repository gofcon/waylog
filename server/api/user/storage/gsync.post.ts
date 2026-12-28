import { gsyncLinkResponseSchema, gsyncLinkSchema } from '#shared/schemas/storage'
import { formatStorageFolderList, normalizeStorageEndpoint, normalizeStorageFolder, resolveFolderListsFromGsync } from '#shared/utils/storageFolders'
import { getDb } from '../../../utils/db'
import { ensureSyncWebhookToken, getGsyncServerUrl, gsyncErrorCode, gsyncErrorMessage } from '../../../utils/gsyncLink'
import { openSecret, sealSecret } from '../../../utils/secretBox'
import { getUserStorageRow } from '../../../utils/userStorage'
import { toUserStorageState } from '../../../utils/userStorageState'
import { readBodyWith } from '../../../utils/validation'

/**
 * gsync 연결 코드로 개인 저장소 등록
 * - gsync 주소는 관리자가 정함 (설정 > gsync 서버). 사용자는 연결 코드만 넣음
 * 1. gsync 에 코드와 이 사용자의 동기화 웹훅 주소를 보냄 (POST {gsync}/api/app-link, 코드는 한 번만 쓸 수 있음)
 * 2. 받은 저장소 정보 · 읽기 전용 키 · 알림 서명 비밀 값 · 앱 토큰을 저장 (키 · 비밀 값 · 토큰은 암호화)
 *    - gsync 의 저장소 기본 경로(basePath)가 루트 폴더. 타임라인 · 사진 · 메모 폴더는 지금 값(기본 gsync 와 같음)
 * 3. gsync 에 시험 알림을 요청해 웹훅이 닿는지 확인
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id
  const body = await readBodyWith(event, gsyncLinkSchema)
  const db = await getDb()
  const gsyncUrl = await getGsyncServerUrl(db)
  if (!gsyncUrl) {
    throw createError({ statusCode: 409, statusMessage: '관리자가 아직 gsync 주소를 등록하지 않았습니다.' })
  }

  const hookToken = await ensureSyncWebhookToken(db, userId)
  const hookUrl = `${getRequestURL(event).origin}/api/hooks/sync?token=${hookToken}`

  let raw: unknown
  try {
    raw = await $fetch(`${gsyncUrl}/api/app-link`, {
      method: 'POST',
      body: { code: body.code, name: 'GLog', url: hookUrl },
      timeout: 15000
    })
  } catch (err: unknown) {
    const code = gsyncErrorCode(err)
    throw createError({ statusCode: code === 'LINK_CODE_INVALID' ? 400 : 502, statusMessage: gsyncErrorMessage(code) })
  }
  const parsed = gsyncLinkResponseSchema.safeParse(raw)
  if (!parsed.success) {
    throw createError({ statusCode: 502, statusMessage: 'gsync 응답 형식을 알 수 없습니다. gsync 주소를 확인해 주세요.' })
  }
  const link = parsed.data
  const endpoint = normalizeStorageEndpoint(link.storage.endpoint)
  if (!endpoint) {
    throw createError({ statusCode: 502, statusMessage: 'gsync 저장소 주소가 https 가 아닙니다.' })
  }

  const existing = await getUserStorageRow(db, userId)
  const key = link.storageKey
  // 키를 못 받았으면 비워 둠 → 설정 화면에서 직접 입력
  const secretEnc = key ? sealSecret(key.secretAccessKey) : ''
  const rootFolder = normalizeStorageFolder(link.storage.basePath ?? '') ?? ''
  // gsync 가 내려준 folders([{ name, kind, category, path }])로 분류별 다중 폴더를 자동 식별 (basePath 중복 제거 · 중첩 정리)
  const resolvedFolders = resolveFolderListsFromGsync(link.folders, {
    track: existing?.track_folder,
    timeline: existing?.timeline_folder,
    photos: existing?.photos_folder,
    memos: existing?.memos_folder
  }, rootFolder)
  const gsyncFoldersJson = Array.isArray(link.folders) ? JSON.stringify(link.folders) : null
  await db.run(
    `INSERT INTO user_storages (user_id, storage_provider, endpoint, bucket, region, access_key_id, secret_enc, read_only, root_folder,
       track_folder, timeline_folder, photos_folder, memos_folder, gsync_folders_json, gsync_url, gsync_link_id, gsync_token_enc, gsync_secret_enc, gsync_linked_at)
     VALUES (?, 'gsync', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       storage_provider = 'gsync',
       endpoint = excluded.endpoint, bucket = excluded.bucket, region = excluded.region,
       access_key_id = excluded.access_key_id, secret_enc = excluded.secret_enc, read_only = excluded.read_only,
       root_folder = excluded.root_folder,
       track_folder = excluded.track_folder,
       timeline_folder = excluded.timeline_folder, photos_folder = excluded.photos_folder, memos_folder = excluded.memos_folder,
       gsync_folders_json = excluded.gsync_folders_json,
       gsync_url = excluded.gsync_url, gsync_link_id = excluded.gsync_link_id,
       gsync_token_enc = excluded.gsync_token_enc, gsync_secret_enc = excluded.gsync_secret_enc,
       gsync_linked_at = CURRENT_TIMESTAMP, last_error = NULL, updated_at = CURRENT_TIMESTAMP`,
    [
      userId, endpoint, link.storage.bucket, link.storage.region || 'auto', key?.accessKeyId ?? '', secretEnc, key ? 1 : 0, rootFolder,
      formatStorageFolderList(resolvedFolders.track),
      formatStorageFolderList(resolvedFolders.timeline),
      formatStorageFolderList(resolvedFolders.photos),
      formatStorageFolderList(resolvedFolders.memos),
      gsyncFoldersJson,
      gsyncUrl, link.id, sealSecret(link.token), sealSecret(link.secret)
    ]
  )

  // 시험 알림 (서명 비밀 값을 저장한 뒤라야 웹훅이 서명을 확인할 수 있음)
  let test: { ok: boolean, error?: string | null }
  try {
    test = await $fetch<{ ok: boolean, error?: string | null }>(`${gsyncUrl}/api/app-link/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${link.token}` },
      timeout: 15000
    })
  } catch (err: unknown) {
    test = { ok: false, error: gsyncErrorCode(err) || 'TEST_FAILED' }
  }

  const row = await getUserStorageRow(db, userId)
  return {
    state: toUserStorageState(row),
    keyReceived: Boolean(key && openSecret(secretEnc)),
    folders: link.folders ?? null,
    test: { ok: Boolean(test.ok), error: test.error ?? null }
  }
})

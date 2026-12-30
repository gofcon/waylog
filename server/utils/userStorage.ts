import type { WaylogDb } from './db'
import type { S3Config } from './s3Client'
import { openSecret } from './secretBox'
import { JOURNALS_FOLDER, joinStorageFolder, joinStorageFolderList, type StorageFolderKind } from '#shared/utils/storageFolders'
import { TRACE_FOLDER } from '#shared/utils/trace'

/**
 * 개인 저장소 (사용자마다 자기 S3 호환 버킷 · R2). 시스템 공용 저장소는 없음
 * - 타임라인 · 사진 · 메모는 각자 등록한 폴더에서 읽는다
 */
export interface UserStorageRow {
  user_id: string
  endpoint: string
  bucket: string
  region: string
  access_key_id: string
  secret_enc: string
  /** 버킷 안의 루트 폴더. 세 폴더는 이 아래 경로 */
  root_folder: string
  /** 1 = 읽기 전용 키 (앱에서 올리기 · 저장소 파일 삭제 안 함) */
  read_only: number
  track_folder: string
  timeline_folder: string
  photos_folder: string
  memos_folder: string
  drafts_folder?: string | null
  /** 앱에 보낼 시스템 장소 (PlaceSendSelection) */
  place_groups_json?: string | null
  last_checked_at: string | null
  last_error: string | null
  updated_at: string | null
}

export interface UserStorage {
  s3: S3Config
  /** 버킷 안의 루트 폴더 (정규화된 'a/b/' 또는 '') */
  rootFolder: string
  /** 루트 폴더까지 붙인 대표 경로 (업로드 등 단일 경로용) */
  folders: Record<StorageFolderKind, string>
  /** 루트 폴더까지 붙인 일기 초안(drafts) 폴더 경로 (미설정 시 '') */
  draftsFolder: string
  /** 루트 폴더까지 붙인 완성된 일기(.md) 폴더 */
  journalsFolder: string
  /** 루트 폴더까지 붙인 앱의 하루 동선 폴더 */
  traceFolder: string
  /** 루트 폴더까지 붙인 전체 경로 목록 (다중 폴더 스캔 · 최장 경로 우선 매칭용) */
  folderLists: Record<StorageFolderKind, string[]>
  readOnly: boolean
}

export async function getUserStorageRow(db: WaylogDb, userId: string): Promise<UserStorageRow | undefined> {
  return db.get<UserStorageRow>('SELECT * FROM user_storages WHERE user_id = ?', [userId])
}

export function toUserStorage(row: UserStorageRow): UserStorage | null {
  const secretAccessKey = row.secret_enc ? openSecret(row.secret_enc) : null
  if (!secretAccessKey) return null
  const folderLists: Record<StorageFolderKind, string[]> = {
    track: joinStorageFolderList(row.root_folder, row.track_folder, { allowEmpty: true }),
    timeline: joinStorageFolderList(row.root_folder, row.timeline_folder, { allowEmpty: true }),
    photos: joinStorageFolderList(row.root_folder, row.photos_folder),
    memos: joinStorageFolderList(row.root_folder, row.memos_folder)
  }
  const draftsList = joinStorageFolderList(row.root_folder, row.drafts_folder, { allowEmpty: true })
  return {
    s3: {
      endpoint: row.endpoint,
      bucket: row.bucket,
      region: row.region || 'auto',
      accessKeyId: row.access_key_id,
      secretAccessKey
    },
    rootFolder: row.root_folder || '',
    folders: {
      track: folderLists.track[0] || '',
      timeline: folderLists.timeline[0] || '',
      photos: folderLists.photos[0] || '',
      memos: folderLists.memos[0] || ''
    },
    draftsFolder: draftsList[0] || '',
    journalsFolder: joinStorageFolder(row.root_folder, JOURNALS_FOLDER),
    traceFolder: joinStorageFolder(row.root_folder, TRACE_FOLDER),
    folderLists,
    readOnly: Number(row.read_only) === 1
  }
}

/** 앱에서 저장소에 쓰려는 곳 (사진 올리기). 읽기 전용 키면 409 */
export function assertWritableStorage(storage: UserStorage): void {
  if (storage.readOnly) {
    throw createError({ statusCode: 409, statusMessage: '저장된 키가 읽기 전용이라 저장소에 올릴 수 없습니다. 설정 > 개인 저장소에서 읽기 · 쓰기 권한이 있는 Access Key 를 다시 입력해 주세요.' })
  }
}

/** 등록 안 됐거나 비밀 키를 열 수 없으면 null */
export async function getUserStorage(db: WaylogDb, userId: string | null | undefined): Promise<UserStorage | null> {
  if (!userId) return null
  const row = await getUserStorageRow(db, userId)
  return row ? toUserStorage(row) : null
}

/** 쓰려는 곳의 저장소. 없으면 409 로 안내 */
export async function requireUserStorage(db: WaylogDb, userId: string | null | undefined): Promise<UserStorage> {
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: '로그인이 필요합니다.' })
  }
  const row = await getUserStorageRow(db, userId)
  if (!row) {
    throw createError({ statusCode: 409, statusMessage: '개인 저장소가 등록되지 않았습니다. 설정 > 개인 저장소에서 먼저 등록해 주세요.' })
  }
  const storage = toUserStorage(row)
  if (!storage) {
    throw createError({ statusCode: 409, statusMessage: '개인 저장소의 비밀 키를 읽을 수 없습니다. 설정 > 개인 저장소에서 비밀 키를 다시 입력해 주세요.' })
  }
  return storage
}

// ── 이미 가져온 파일 (바뀐 파일만 다시 읽기) ─────────────────

type ProcessedFileKind = StorageFolderKind | 'places' | 'trace'

export async function getProcessedFiles(db: WaylogDb, userId: string, kind: ProcessedFileKind): Promise<Map<string, string>> {
  const rows = await db.all<{ object_key: string, etag: string }>(
    'SELECT object_key, etag FROM user_storage_files WHERE user_id = ? AND kind = ?',
    [userId, kind]
  )
  return new Map(rows.map(r => [r.object_key, r.etag]))
}

export async function markFilesProcessed(
  db: WaylogDb,
  userId: string,
  kind: ProcessedFileKind,
  files: { key: string, etag: string, size: number }[]
): Promise<void> {
  if (!files.length) return
  await db.batch(files.map(f => ({
    sql: `INSERT INTO user_storage_files (user_id, kind, object_key, etag, size, processed_at)
          VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(user_id, kind, object_key) DO UPDATE SET
            etag = excluded.etag, size = excluded.size, processed_at = CURRENT_TIMESTAMP`,
    args: [userId, kind, f.key, f.etag, f.size]
  })))
}

/** 목록의 파일이 지난번과 같은지 (etag, 없으면 크기 · 수정 시각) */
export function fileFingerprint(obj: { etag?: string, size: number, lastModified: string | null }): string {
  return obj.etag || `${obj.size}:${obj.lastModified || ''}`
}

// ── 사용자가 삭제한 앱의 기록 (저장소 파일을 다시 읽을 때 되살아나지 않도록) ──

const DELETED_KIND = 'memos_deleted'

/** 저장소 파일에서 온 기록인지 */
export const isStoredEventId = (id: string) => id.startsWith('memo_') || id.startsWith('trace_')

export async function recordDeletedEventIds(
  runner: Pick<WaylogDb, 'run'>,
  userId: string | null | undefined,
  eventIds: string[]
): Promise<void> {
  if (!userId) return
  for (const id of new Set(eventIds.filter(isStoredEventId))) {
    await runner.run(
      `INSERT OR IGNORE INTO user_storage_files (user_id, kind, object_key, etag, size, processed_at)
       VALUES (?, ?, ?, 'deleted', 0, CURRENT_TIMESTAMP)`,
      [userId, DELETED_KIND, id]
    )
  }
}

export async function getDeletedEventIds(db: WaylogDb, userId: string): Promise<Set<string>> {
  const rows = await db.all<{ object_key: string }>(
    'SELECT object_key FROM user_storage_files WHERE user_id = ? AND kind = ?',
    [userId, DELETED_KIND]
  )
  return new Set(rows.map(r => r.object_key))
}

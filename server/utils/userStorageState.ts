import type { GsyncStoredFolder, UserStorageState } from '#shared/types/domain'
import { DEFAULT_STORAGE_FOLDERS, joinStorageFolderList } from '#shared/utils/storageFolders'
import { openSecret } from './secretBox'
import type { UserStorageRow } from './userStorage'

function parseGsyncFolders(raw: string | null | undefined): GsyncStoredFolder[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function toUserStorageState(row: UserStorageRow | undefined): UserStorageState {
  if (!row) {
    return {
      configured: false,
      provider: 'gsync',
      endpoint: '',
      bucket: '',
      region: 'auto',
      accessKeyId: '',
      hasSecret: false,
      secretUnreadable: false,
      readOnly: false,
      gsync: null,
      gsyncFolders: [],
      rootFolder: '',
      trackFolder: DEFAULT_STORAGE_FOLDERS.track,
      timelineFolder: DEFAULT_STORAGE_FOLDERS.timeline,
      photosFolder: DEFAULT_STORAGE_FOLDERS.photos,
      memosFolder: DEFAULT_STORAGE_FOLDERS.memos,
      draftsFolder: '',
      paths: { ...DEFAULT_STORAGE_FOLDERS, drafts: '' },
      lastCheckedAt: null,
      lastError: null
    }
  }
  const readable = Boolean(row.secret_enc && openSecret(row.secret_enc))
  const provider = row.storage_provider === 'gtrace' ? 'gtrace' : 'gsync'
  return {
    configured: true,
    provider,
    endpoint: row.endpoint,
    bucket: row.bucket,
    region: row.region || 'auto',
    accessKeyId: row.access_key_id,
    hasSecret: readable,
    // 키를 받지 못했으면(gsync 에서 전달을 허락하지 않음) 입력 필요, 저장된 키를 못 열면 다시 입력
    secretUnreadable: Boolean(row.secret_enc) && !readable,
    readOnly: Number(row.read_only) === 1,
    gsync: row.gsync_url ? { url: row.gsync_url, linkedAt: row.gsync_linked_at } : null,
    gsyncFolders: parseGsyncFolders(row.gsync_folders_json),
    rootFolder: row.root_folder || '',
    trackFolder: row.track_folder || '',
    timelineFolder: row.timeline_folder,
    photosFolder: row.photos_folder,
    memosFolder: row.memos_folder,
    draftsFolder: row.drafts_folder || '',
    paths: {
      track: joinStorageFolderList(row.root_folder, row.track_folder, { allowEmpty: true }).join(', '),
      timeline: joinStorageFolderList(row.root_folder, row.timeline_folder).join(', '),
      photos: joinStorageFolderList(row.root_folder, row.photos_folder).join(', '),
      memos: joinStorageFolderList(row.root_folder, row.memos_folder).join(', '),
      drafts: joinStorageFolderList(row.root_folder, row.drafts_folder, { allowEmpty: true }).join(', ')
    },
    lastCheckedAt: row.last_checked_at,
    lastError: row.last_error
  }
}

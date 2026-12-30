import type { UserStorageState } from '#shared/types/domain'
import { DEFAULT_STORAGE_FOLDERS, JOURNALS_FOLDER, joinStorageFolder, joinStorageFolderList } from '#shared/utils/storageFolders'
import { openSecret } from './secretBox'
import type { UserStorageRow } from './userStorage'

export function toUserStorageState(row: UserStorageRow | undefined): UserStorageState {
  if (!row) {
    return {
      configured: false,
      endpoint: '',
      bucket: '',
      region: 'auto',
      accessKeyId: '',
      hasSecret: false,
      secretUnreadable: false,
      readOnly: false,
      rootFolder: DEFAULT_STORAGE_FOLDERS.root,
      trackFolder: DEFAULT_STORAGE_FOLDERS.track,
      timelineFolder: DEFAULT_STORAGE_FOLDERS.timeline,
      photosFolder: DEFAULT_STORAGE_FOLDERS.photos,
      memosFolder: DEFAULT_STORAGE_FOLDERS.memos,
      draftsFolder: DEFAULT_STORAGE_FOLDERS.drafts,
      paths: { track: '', timeline: '', photos: '', memos: '', drafts: '', journals: '' },
      lastCheckedAt: null,
      lastError: null
    }
  }
  const readable = Boolean(row.secret_enc && openSecret(row.secret_enc))
  return {
    configured: true,
    endpoint: row.endpoint,
    bucket: row.bucket,
    region: row.region || 'auto',
    accessKeyId: row.access_key_id,
    hasSecret: readable,
    // 저장된 키를 못 열면 다시 입력
    secretUnreadable: Boolean(row.secret_enc) && !readable,
    readOnly: Number(row.read_only) === 1,
    rootFolder: row.root_folder || '',
    trackFolder: row.track_folder || '',
    timelineFolder: row.timeline_folder,
    photosFolder: row.photos_folder,
    memosFolder: row.memos_folder,
    draftsFolder: row.drafts_folder || '',
    paths: {
      track: joinStorageFolderList(row.root_folder, row.track_folder, { allowEmpty: true }).join(', '),
      timeline: joinStorageFolderList(row.root_folder, row.timeline_folder, { allowEmpty: true }).join(', '),
      photos: joinStorageFolderList(row.root_folder, row.photos_folder).join(', '),
      memos: joinStorageFolderList(row.root_folder, row.memos_folder).join(', '),
      drafts: joinStorageFolderList(row.root_folder, row.drafts_folder, { allowEmpty: true }).join(', '),
      journals: joinStorageFolder(row.root_folder, JOURNALS_FOLDER)
    },
    lastCheckedAt: row.last_checked_at,
    lastError: row.last_error
  }
}

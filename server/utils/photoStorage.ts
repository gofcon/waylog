import type { EventPhoto } from '#shared/types/domain'
import type { SqlArg, WaylogDb } from './db'
import { deleteS3Object } from './s3Client'
import { getUserStorage } from './userStorage'

/**
 * 개인 저장소 사진 폴더 안의 새 사진 경로: {사진 폴더}{yyyy}/{MM}/{id}.{ext}
 */
export function buildUserPhotoKey(photosFolder: string, id: string, dateStr: string, ext: string): string {
  const yyyy = /^\d{4}/.test(dateStr) ? dateStr.slice(0, 4) : 'misc'
  const mm = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(5, 7) : '00'
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg'
  return `${photosFolder}${yyyy}/${mm}/${id}.${safeExt}`
}

export interface NewPhoto {
  id: string
  userId: string
  eventId: string | null
  journalDate: string
  filePath: string
  originalName: string
  mimeType: string
  fileSize: number
  lat: number | null
  lng: number | null
  /** YYYY-MM-DDTHH:mm:ss+09:00 */
  takenAt: string | null
  caption?: string
  storageType: 's3' | 's3_ref'
  externalPath?: string | null
}

/** event_photos 추가 문장. 같은 id 가 있으면 내 사진일 때만 바꿈 (replace) · 그대로 둠 (기본) */
export function insertPhotoStatement(photo: NewPhoto, options: { replace?: boolean } = {}): { sql: string, args: SqlArg[] } {
  return {
    sql: `INSERT INTO event_photos (
            id, user_id, event_id, journal_date, file_path, original_name, mime_type, file_size,
            lat, lng, taken_at, caption, storage_type, external_path, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO ${options.replace
            ? `UPDATE SET event_id = excluded.event_id, journal_date = excluded.journal_date, file_path = excluded.file_path,
                 original_name = excluded.original_name, mime_type = excluded.mime_type, file_size = excluded.file_size,
                 lat = excluded.lat, lng = excluded.lng, taken_at = excluded.taken_at, caption = excluded.caption
               WHERE event_photos.user_id = excluded.user_id`
            : 'NOTHING'}`,
    args: [
      photo.id, photo.userId, photo.eventId, photo.journalDate, photo.filePath, photo.originalName, photo.mimeType, photo.fileSize,
      photo.lat, photo.lng, photo.takenAt, photo.caption || '', photo.storageType, photo.externalPath ?? null, Date.now()
    ]
  }
}

export async function deleteStoredPhotoBacking(db: WaylogDb, storageType: string, filePath: string, ownerUserId: string | null) {
  if (storageType === 's3_ref' || !filePath) {
    // 저장소에서 스캔·참조한 사진은 원본 파일을 절대 삭제하지 않음
    return
  }
  if (storageType === 's3') {
    // 앱에서 올린 사진: 올린 사람의 개인 저장소에서 지움
    const storage = await getUserStorage(db, ownerUserId)
    // 읽기 전용 키면 저장소 파일은 남김
    if (storage && !storage.readOnly) {
      try {
        await deleteS3Object(storage.s3, filePath)
      } catch (err: unknown) {
        console.warn('[PhotoStorage] 저장소 객체 삭제 실패:', getErrorMessage(err))
      }
    }
  }
}

/** 기록을 지우기 전에 그 기록의 사진도 지움 (앱에서 올린 파일은 저장소에서도) */
export async function deletePhotosForEventIds(db: WaylogDb, eventIds: string[]) {
  if (!eventIds || eventIds.length === 0) return
  const placeholders = eventIds.map(() => '?').join(',')
  const rows = await db.all<{ file_path: string, storage_type: string, user_id: string | null }>(
    `
    SELECT file_path, COALESCE(storage_type, 'local_upload') as storage_type, user_id
    FROM event_photos
    WHERE event_id IN (${placeholders})
  `,
    eventIds
  )
  for (const r of rows) {
    await deleteStoredPhotoBacking(db, r.storage_type, r.file_path, r.user_id)
  }
  await db.run(`DELETE FROM event_photos WHERE event_id IN (${placeholders})`, eventIds)
}

/** 사진 주소: 항상 앱 경로. 저장소 사진은 이 경로가 올린 사람의 저장소 임시 주소로 넘겨 줌 */
export function resolvePhotoClientUrl(row: { id: string }): string {
  return `/api/photos/${row.id}`
}

/**
 * 이벤트 목록에 사진 첨부
 * - viewerUserId 지정 시 본인 사진 + 공유(is_shared NULL/1) 사진만 첨부
 */
/** 합쳐진 방문(merged_node_ids)에 연결된 사진은 화면에 남은 방문에 붙임 */
export async function attachPhotosToEvents<T extends { id: string, photos?: EventPhoto[], merged_node_ids?: string[] }>(
  db: WaylogDb,
  events: T[],
  viewerUserId?: string
): Promise<T[]> {
  if (!events || events.length === 0) return events

  const ids = [...new Set(events.flatMap(e => [e.id, ...(e.merged_node_ids || [])]).filter(Boolean))]
  if (ids.length === 0) return events

  const photoMap = new Map<string, EventPhoto[]>()
  const CHUNK_SIZE = 400

  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE)
    const placeholders = chunk.map(() => '?').join(',')
    const rows = await db.all<Omit<EventPhoto, 'url'> & { file_path?: string }>(
      `
      SELECT id, event_id, journal_date, file_path, original_name, mime_type, file_size, lat, lng, taken_at, caption,
             COALESCE(storage_type, 'local_upload') as storage_type, external_path, created_at,
             user_id, COALESCE(is_shared, 1) as is_shared
      FROM event_photos
      WHERE event_id IN (${placeholders})
        ${viewerUserId ? 'AND (user_id = ? OR COALESCE(is_shared, 1) = 1)' : ''}
      ORDER BY taken_at IS NULL, taken_at ASC, created_at ASC
    `,
      viewerUserId ? [...chunk, viewerUserId] : chunk
    )

    for (const row of rows) {
      const { file_path, ...rest } = row
      const list = photoMap.get(row.event_id!) || []
      list.push({
        ...rest,
        url: resolvePhotoClientUrl({ id: row.id })
      })
      photoMap.set(row.event_id!, list)
    }
  }

  for (const ev of events) {
    const photos = [ev.id, ...(ev.merged_node_ids || [])].flatMap(id => photoMap.get(id) || [])
    if (ev.merged_node_ids?.length) photos.sort((a, b) => String(a.taken_at || '9').localeCompare(String(b.taken_at || '9')))
    ev.photos = photos
  }
  return events
}

/** 사용자가 웹에서 직접 정한 저장소 사진으로 표시. 앱의 연결이 덮어쓰지 않음 */
export async function markPhotosManual(db: Pick<WaylogDb, 'run'>, userId: string, filePaths: string[]): Promise<void> {
  for (const path of filePaths) {
    await db.run('INSERT OR IGNORE INTO manual_photos (user_id, file_path) VALUES (?, ?)', [userId, path])
  }
}

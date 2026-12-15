import fs from 'node:fs'
import path from 'node:path'
import type { EventPhoto } from '#shared/types/domain'
import type { WaylogDb } from './db'
import { parsePhotoLibraryPaths } from './photoFolderScanner'
import { deleteS3Object, getS3Config, getS3ObjectReadUrl } from './s3Client'

export const PHOTOS_ROOT_DIR = path.resolve(process.cwd(), 'data', 'uploads', 'photos')

export async function getConfiguredPhotoLibraryRoots(db: WaylogDb): Promise<string[]> {
  const row = await db.get<{ value?: string }>(
    'SELECT value FROM settings WHERE key = \'photo_library_paths\''
  )
  return parsePhotoLibraryPaths(row?.value || '')
}

export function buildUserS3PhotoPrefix(userId: string): string {
  const safeUser = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
  if (!safeUser) return 'photos/'
  return `photos/u/${safeUser}/`
}

export function buildPhotoObjectKey(id: string, dateStr: string, ext: string, userId?: string | null): string {
  const monthDir = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : 'misc'
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg'
  if (userId && userId.trim()) {
    return `${buildUserS3PhotoPrefix(userId)}${monthDir}/${id}.${safeExt}`
  }
  return `photos/${monthDir}/${id}.${safeExt}`
}

export function savePhotoBuffer(id: string, dateStr: string, ext: string, buffer: Buffer): string {
  const monthDir = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : 'misc'
  const targetDir = path.join(PHOTOS_ROOT_DIR, monthDir)
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true })
  }
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg'
  const fileName = `${id}.${safeExt}`
  const fullPath = path.join(targetDir, fileName)
  fs.writeFileSync(fullPath, buffer)
  return `${monthDir}/${fileName}`
}

export function resolvePhotoAbsolutePath(relPath: string): string | null {
  if (!relPath || relPath.includes('..') || path.isAbsolute(relPath)) {
    return null
  }
  const resolved = path.resolve(PHOTOS_ROOT_DIR, relPath)
  const rootWithSep = PHOTOS_ROOT_DIR.endsWith(path.sep) ? PHOTOS_ROOT_DIR : PHOTOS_ROOT_DIR + path.sep
  if (!resolved.startsWith(rootWithSep)) {
    return null
  }
  return resolved
}

export function deletePhotoFileQuietly(relPath: string) {
  try {
    const abs = resolvePhotoAbsolutePath(relPath)
    if (abs && fs.existsSync(abs)) {
      fs.unlinkSync(abs)
    }
  } catch (err: unknown) {
    console.warn('[PhotoStorage] 파일 삭제 실패:', getErrorMessage(err))
  }
}

export async function deleteStoredPhotoBacking(storageType: string, filePath: string) {
  if (storageType === 'external_ref' || storageType === 's3_ref' || !filePath) {
    // 외부 폴더 / S3(R2) 참조 사진은 원본 백업 파일을 절대 삭제하지 않음
    return
  }
  if (storageType === 's3') {
    const s3 = getS3Config()
    if (s3) {
      try {
        await deleteS3Object(s3, filePath)
      } catch (err: unknown) {
        console.warn('[PhotoStorage] S3 객체 삭제 실패:', getErrorMessage(err))
      }
    }
    return
  }
  deletePhotoFileQuietly(filePath)
}

export async function deletePhotosForEventIds(db: WaylogDb, eventIds: string[]) {
  if (!eventIds || eventIds.length === 0) return
  const placeholders = eventIds.map(() => '?').join(',')
  const rows = await db.all<{ file_path: string, storage_type: string }>(
    `
    SELECT file_path, COALESCE(storage_type, 'local_upload') as storage_type
    FROM event_photos
    WHERE event_id IN (${placeholders})
  `,
    eventIds
  )
  for (const r of rows) {
    await deleteStoredPhotoBacking(r.storage_type, r.file_path)
  }
}

export function resolvePhotoClientUrl(row: { id: string, storage_type?: string | null, file_path?: string | null }): string {
  if ((row.storage_type === 's3' || row.storage_type === 's3_ref') && row.file_path) {
    const s3 = getS3Config()
    if (s3) {
      return getS3ObjectReadUrl(s3, row.file_path, 3600)
    }
  }
  return `/api/photos/${row.id}`
}

export async function attachPhotosToEvents<T extends { id: string, photos?: EventPhoto[] }>(
  db: WaylogDb,
  events: T[]
): Promise<T[]> {
  if (!events || events.length === 0) return events

  const ids = events.map(e => e.id).filter(Boolean)
  if (ids.length === 0) return events

  const photoMap = new Map<string, EventPhoto[]>()
  const CHUNK_SIZE = 400

  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE)
    const placeholders = chunk.map(() => '?').join(',')
    const rows = await db.all<Omit<EventPhoto, 'url'> & { file_path?: string }>(
      `
      SELECT id, event_id, journal_date, file_path, original_name, mime_type, file_size, lat, lng, taken_at, caption,
             COALESCE(storage_type, 'local_upload') as storage_type, external_path, created_at
      FROM event_photos
      WHERE event_id IN (${placeholders})
      ORDER BY COALESCE(taken_at, created_at) ASC
    `,
      chunk
    )

    for (const row of rows) {
      const { file_path, ...rest } = row
      const list = photoMap.get(row.event_id) || []
      list.push({
        ...rest,
        url: resolvePhotoClientUrl({ id: row.id, storage_type: row.storage_type, file_path })
      })
      photoMap.set(row.event_id, list)
    }
  }

  for (const ev of events) {
    ev.photos = photoMap.get(ev.id) || []
  }
  return events
}

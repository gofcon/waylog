import fs from 'node:fs'
import path from 'node:path'
import type { EventPhoto } from '#shared/types/domain'
import type { WaylogDb } from './db'
import { parsePhotoLibraryPaths } from './photoFolderScanner'
import type { PhotoMatchEventCandidate } from './photoMatcher'
import { deleteS3Object, getS3Config, getS3ObjectReadUrl } from './s3Client'

export const PHOTOS_ROOT_DIR = path.resolve(process.cwd(), 'data', 'uploads', 'photos')

export async function getConfiguredPhotoLibraryRoots(db: WaylogDb): Promise<string[]> {
  const row = await db.get<{ value?: string }>(
    'SELECT value FROM settings WHERE key = \'photo_library_paths\''
  )
  return parsePhotoLibraryPaths(row?.value || '')
}

export function extractEmailSlug(
  email?: string | null,
  fallbackName?: string | null,
  fallbackId?: string | null
): string {
  const emailLocal = String(email || '').split('@')[0] || ''
  const raw = emailLocal || String(fallbackName || '') || String(fallbackId || '')
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 24)
  if (cleaned) return cleaned
  const idPart = String(fallbackId || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 8)
  return idPart || 'user'
}

export function buildUserS3PhotoPrefix(slugOrUserId: string): string {
  const safe = String(slugOrUserId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
  if (!safe) return 'photos/'
  return `photos/u/${safe}/`
}

/**
 * 스마트폰(FolderSync 등)에서도 쉽게 입력할 수 있도록
 * 이메일 아이디(@ 앞부분) 기반의 짧은 사용자 전용 Prefix(예: photos/u/hong/)를 결정적으로 생성
 * (동일 앞부분 충돌 시에만 가입순 -2, -3 접미사 부여)
 */
export async function resolveUserS3PhotoPrefix(db: WaylogDb, userId: string): Promise<string> {
  const target = await db.get<{ id: string, email?: string | null, name?: string | null }>(
    'SELECT id, email, name FROM user WHERE id = ?',
    [userId]
  )
  if (!target) {
    return buildUserS3PhotoPrefix(userId)
  }

  const baseSlug = extractEmailSlug(target.email, target.name, target.id)
  const allUsers = await db.all<{ id: string, email?: string | null, name?: string | null }>(
    'SELECT id, email, name FROM user ORDER BY createdAt ASC, id ASC'
  )

  let dupIndex = 0
  for (const u of allUsers) {
    if (extractEmailSlug(u.email, u.name, u.id) === baseSlug) {
      dupIndex++
      if (u.id === target.id) break
    }
  }

  const finalSlug = dupIndex > 1 ? `${baseSlug}-${dupIndex}` : baseSlug
  return buildUserS3PhotoPrefix(finalSlug)
}

export function buildPhotoObjectKey(id: string, dateStr: string, ext: string, prefixOrUserId?: string | null): string {
  const monthDir = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : 'misc'
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg'
  if (prefixOrUserId && prefixOrUserId.trim()) {
    const trimmed = prefixOrUserId.trim()
    const prefix = trimmed.startsWith('photos/')
      ? (trimmed.endsWith('/') ? trimmed : `${trimmed}/`)
      : buildUserS3PhotoPrefix(trimmed)
    return `${prefix}${monthDir}/${id}.${safeExt}`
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

/**
 * 이벤트 목록에 사진 첨부
 * - viewerUserId 지정 시 본인 사진 + 공유(is_shared NULL/1) 사진만 첨부
 */
export async function attachPhotosToEvents<T extends { id: string, photos?: EventPhoto[] }>(
  db: WaylogDb,
  events: T[],
  viewerUserId?: string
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
             COALESCE(storage_type, 'local_upload') as storage_type, external_path, created_at,
             user_id, COALESCE(is_shared, 1) as is_shared
      FROM event_photos
      WHERE event_id IN (${placeholders})
        ${viewerUserId ? 'AND (user_id = ? OR COALESCE(is_shared, 1) = 1)' : ''}
      ORDER BY COALESCE(taken_at, created_at) ASC
    `,
      viewerUserId ? [...chunk, viewerUserId] : chunk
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

/**
 * Turso(libSQL) 호환 날짜별 사진 매칭 후보 로더
 * - 상관 서브쿼리(e.lat 참조) 대신 location_cache를 1회 별도 조회 후 메모리에서 반경 매칭
 */
export function createPhotoCandidateLoader(
  db: WaylogDb,
  userId?: string | null
): (dateStr: string) => Promise<PhotoMatchEventCandidate[]> {
  let locationRadiusRowsPromise: Promise<Array<{ lat: number, lng: number, radius: number }>> | null = null
  const candidateCache = new Map<string, PhotoMatchEventCandidate[]>()

  const getLocationRadii = () => {
    if (!locationRadiusRowsPromise) {
      locationRadiusRowsPromise = db.all<{ lat: number, lng: number, radius: number }>(
        'SELECT lat, lng, COALESCE(radius, 30) as radius FROM location_cache WHERE lat IS NOT NULL AND lng IS NOT NULL'
      )
    }
    return locationRadiusRowsPromise
  }

  return async (dateStr: string): Promise<PhotoMatchEventCandidate[]> => {
    if (!dateStr) return []
    if (candidateCache.has(dateStr)) return candidateCache.get(dateStr)!

    const whereUser = userId ? 'AND (e.user_id = ? OR e.user_id IS NULL)' : ''
    const params: (string | number)[] = userId ? [dateStr, userId] : [dateStr]

    const [rows, locationRadii] = await Promise.all([
      db.all<PhotoMatchEventCandidate>(
        `
        SELECT
          e.id, e.journal_date, e.timestamp, e.title, e.custom_title,
          e.lat, e.lng, e.metadata_json, e.source, e.category
        FROM timeline_events e
        WHERE e.journal_date = ?
          AND (e.is_hidden IS NULL OR e.is_hidden = 0)
          AND e.source IN ('owntracks', 'timeline', 'manual')
          ${whereUser}
        ORDER BY e.timestamp ASC
      `,
        params
      ),
      getLocationRadii()
    ])

    const enriched = rows.map((ev) => {
      let bestDistSq = Infinity
      let bestRadius = 30
      if (ev.lat != null && ev.lng != null) {
        for (const loc of locationRadii) {
          const dLat = loc.lat - ev.lat
          const dLng = loc.lng - ev.lng
          if (Math.abs(dLat) > 0.0005 || Math.abs(dLng) > 0.0005) continue
          const distSq = dLat * dLat + dLng * dLng
          if (distSq < bestDistSq) {
            bestDistSq = distSq
            bestRadius = Number(loc.radius) || 30
          }
        }
      }
      return { ...ev, radius: bestRadius }
    })

    candidateCache.set(dateStr, enriched)
    return enriched
  }
}

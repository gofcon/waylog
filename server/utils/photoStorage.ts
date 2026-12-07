import fs from 'node:fs';
import path from 'node:path';
import type { EventPhoto } from '#shared/types/domain';
import type { getDb } from './db';
import { parsePhotoLibraryPaths } from './photoFolderScanner';

export const PHOTOS_ROOT_DIR = path.resolve(process.cwd(), 'data', 'uploads', 'photos');

export function getConfiguredPhotoLibraryRoots(db: ReturnType<typeof getDb>): string[] {
  const row = db
    .prepare("SELECT value FROM settings WHERE key = 'photo_library_paths'")
    .get() as { value?: string } | undefined;
  return parsePhotoLibraryPaths(row?.value || '');
}

export function savePhotoBuffer(id: string, dateStr: string, ext: string, buffer: Buffer): string {
  const monthDir = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : 'misc';
  const targetDir = path.join(PHOTOS_ROOT_DIR, monthDir);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
  const fileName = `${id}.${safeExt}`;
  const fullPath = path.join(targetDir, fileName);
  fs.writeFileSync(fullPath, buffer);
  return `${monthDir}/${fileName}`;
}

export function resolvePhotoAbsolutePath(relPath: string): string | null {
  if (!relPath || relPath.includes('..') || path.isAbsolute(relPath)) {
    return null;
  }
  const resolved = path.resolve(PHOTOS_ROOT_DIR, relPath);
  const rootWithSep = PHOTOS_ROOT_DIR.endsWith(path.sep) ? PHOTOS_ROOT_DIR : PHOTOS_ROOT_DIR + path.sep;
  if (!resolved.startsWith(rootWithSep)) {
    return null;
  }
  return resolved;
}

export function deletePhotoFileQuietly(relPath: string) {
  try {
    const abs = resolvePhotoAbsolutePath(relPath);
    if (abs && fs.existsSync(abs)) {
      fs.unlinkSync(abs);
    }
  } catch (err: any) {
    console.warn('[PhotoStorage] 파일 삭제 실패:', err?.message);
  }
}

export function deletePhotosForEventIds(db: ReturnType<typeof getDb>, eventIds: string[]) {
  if (!eventIds || eventIds.length === 0) return;
  const placeholders = eventIds.map(() => '?').join(',');
  const rows = db
    .prepare(`
      SELECT file_path, COALESCE(storage_type, 'local_upload') as storage_type
      FROM event_photos
      WHERE event_id IN (${placeholders})
    `)
    .all(...eventIds) as { file_path: string; storage_type: string }[];
  for (const r of rows) {
    // 외부 폴더 참조(external_ref) 사진은 원본 파일을 절대 삭제하지 않음
    if (r.storage_type === 'local_upload' && r.file_path) {
      deletePhotoFileQuietly(r.file_path);
    }
  }
}

export function attachPhotosToEvents<T extends { id: string; photos?: EventPhoto[] }>(
  db: ReturnType<typeof getDb>,
  events: T[]
): T[] {
  if (!events || events.length === 0) return events;

  const ids = events.map(e => e.id).filter(Boolean);
  if (ids.length === 0) return events;

  const photoMap = new Map<string, EventPhoto[]>();
  const CHUNK_SIZE = 400;

  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT id, event_id, journal_date, original_name, mime_type, file_size, lat, lng, taken_at, caption,
             COALESCE(storage_type, 'local_upload') as storage_type, external_path, created_at
      FROM event_photos
      WHERE event_id IN (${placeholders})
      ORDER BY COALESCE(taken_at, created_at) ASC
    `).all(...chunk) as Omit<EventPhoto, 'url'>[];

    for (const row of rows) {
      const list = photoMap.get(row.event_id) || [];
      list.push({
        ...row,
        url: `/api/photos/${row.id}`
      });
      photoMap.set(row.event_id, list);
    }
  }

  for (const ev of events) {
    ev.photos = photoMap.get(ev.id) || [];
  }
  return events;
}

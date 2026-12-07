import fs from 'node:fs';
import path from 'node:path';

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const SKIPPED_DIR_NAMES = new Set([
  '.git',
  '.trash',
  '@eadir',
  '$recycle.bin',
  'system volume information',
  'node_modules',
  '__macosx'
]);

export interface ScannedImageFile {
  absPath: string;
  fileName: string;
  size: number;
  mtimeMs: number;
}

export interface FolderScanCollectionResult {
  files: ScannedImageFile[];
  accessibleRoots: string[];
  missingRoots: string[];
  truncated: boolean;
}

export function normalizeComparePath(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function parsePhotoLibraryPaths(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  const rawLines = Array.isArray(raw) ? raw : String(raw).split(/\r?\n/);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const line of rawLines) {
    const cleaned = String(line || '')
      .trim()
      .replace(/^["']+|["']+$/g, '')
      .trim();
    if (!cleaned) continue;

    const resolved = path.resolve(cleaned);
    const key = normalizeComparePath(resolved);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(resolved);
    }
  }

  return result;
}

export function isPathInsideRoots(filePath: string, roots: string[]): boolean {
  if (!filePath || !roots || roots.length === 0) return false;
  const target = normalizeComparePath(filePath);

  for (const root of roots) {
    if (!root) continue;
    const normRoot = normalizeComparePath(root);
    const rootWithSep = normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep;
    if (target === normRoot || target.startsWith(rootWithSep)) {
      return true;
    }
  }

  return false;
}

/**
 * 전체 이미지(10MB+)를 메모리에 올리지 않고 앞부분 헤더(기본 128KB)만 빠르게 읽어
 * 매직 바이트 및 JPEG EXIF(GPS·촬영시각)를 파싱하기 위한 버퍼 반환
 */
export function readFileHeaderBytes(absPath: string, maxBytes = 131072): Buffer {
  const fd = fs.openSync(absPath, 'r');
  try {
    const buf = Buffer.allocUnsafe(maxBytes);
    const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    fs.closeSync(fd);
  }
}

export function collectImageFilesRecursive(
  rootDirs: string[],
  options?: { maxFiles?: number; maxDepth?: number }
): FolderScanCollectionResult {
  const maxFiles = Math.max(1, Math.min(10000, options?.maxFiles ?? 3000));
  const maxDepth = Math.max(1, Math.min(16, options?.maxDepth ?? 8));

  const files: ScannedImageFile[] = [];
  const accessibleRoots: string[] = [];
  const missingRoots: string[] = [];
  const seenFiles = new Set<string>();
  let truncated = false;

  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth || truncated) return;

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (files.length >= maxFiles) {
        truncated = true;
        return;
      }

      const name = entry.name;
      if (!name || name.startsWith('.')) continue;

      const fullPath = path.join(dir, name);
      if (entry.isDirectory()) {
        if (SKIPPED_DIR_NAMES.has(name.toLowerCase())) continue;
        walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(name).toLowerCase();
        if (!IMAGE_EXTENSIONS.has(ext)) continue;

        const key = normalizeComparePath(fullPath);
        if (seenFiles.has(key)) continue;
        seenFiles.add(key);

        try {
          const stat = fs.statSync(fullPath);
          if (stat.size <= 0) continue;
          files.push({
            absPath: path.resolve(fullPath),
            fileName: name,
            size: stat.size,
            mtimeMs: stat.mtimeMs
          });
        } catch {}
      }
    }
  };

  for (const rawRoot of rootDirs) {
    const resolved = path.resolve(rawRoot);
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isDirectory()) {
        missingRoots.push(resolved);
        continue;
      }
      accessibleRoots.push(resolved);
      walk(resolved, 0);
    } catch {
      missingRoots.push(resolved);
    }
  }

  return {
    files,
    accessibleRoots,
    missingRoots,
    truncated
  };
}

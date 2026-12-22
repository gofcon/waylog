import path from 'node:path'

/** 예전에 로컬 폴더에서 연결한 사진을 열 때, 설정된 폴더 안의 경로인지 확인 */
export function normalizeComparePath(p: string): string {
  const resolved = path.resolve(p)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

export function parsePhotoLibraryPaths(raw?: string | string[] | null): string[] {
  if (!raw) return []
  const rawLines = Array.isArray(raw) ? raw : String(raw).split(/\r?\n/)
  const seen = new Set<string>()
  const result: string[] = []

  for (const line of rawLines) {
    const cleaned = String(line || '')
      .trim()
      .replace(/^["']+|["']+$/g, '')
      .trim()
    if (!cleaned) continue

    const resolved = path.resolve(cleaned)
    const key = normalizeComparePath(resolved)
    if (!seen.has(key)) {
      seen.add(key)
      result.push(resolved)
    }
  }

  return result
}

export function isPathInsideRoots(filePath: string, roots: string[]): boolean {
  if (!filePath || !roots || roots.length === 0) return false
  const target = normalizeComparePath(filePath)

  for (const root of roots) {
    if (!root) continue
    const normRoot = normalizeComparePath(root)
    const rootWithSep = normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep
    if (target === normRoot || target.startsWith(rootWithSep)) {
      return true
    }
  }

  return false
}

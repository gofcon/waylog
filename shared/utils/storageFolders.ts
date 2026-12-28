/**
 * 개인 저장소(S3 호환 · R2) 폴더 규칙. 순수 함수만 (tests/ 에서 바로 불러 씀)
 * - 메모 폴더 형식은 gsync 의 메시지 받는 곳과 같음:
 *   {폴더}/2026/12/22/131536-<id>.json   받을 때 한 건 (다음 날 합친 뒤 지워짐)
 *   {폴더}/2026/12/2026-12-22.jsonl      다음 날 03:00 에 합친 파일 (한 줄에 한 건)
 *   {폴더}/files/20261222-131536-…       사진 · 파일
 */

export type StorageProvider = 'gsync' | 'gtrace'
export type StorageFolderKind = 'track' | 'timeline' | 'photos' | 'memos'

export const STORAGE_FOLDER_KINDS: readonly StorageFolderKind[] = ['track', 'timeline', 'photos', 'memos'] as const

export const DEFAULT_STORAGE_FOLDERS: Record<StorageFolderKind, string> = {
  track: '',
  timeline: 'timeline/',
  photos: 'photos/',
  memos: 'messages/'
}

export const GTRACE_DEFAULT_FOLDERS = {
  root: 'gtrace/',
  track: 'gps/',
  timeline: '',
  photos: 'folders/',
  memos: 'message/',
  drafts: 'drafts/'
} as const

/** ' /a//b ' → 'a/b/'. 빈 값은 '' (버킷 전체). '..' 은 허용하지 않음 → null */
export function normalizeStorageFolder(raw: unknown): string | null {
  const value = String(raw ?? '').trim().replace(/\\/g, '/')
  if (!value) return ''
  const parts = value.split('/').map(p => p.trim()).filter(Boolean)
  if (parts.some(p => p === '..' || p === '.')) return null
  if (!parts.length) return ''
  const joined = `${parts.join('/')}/`
  return joined.length > 300 ? null : joined
}

/** 루트 폴더 + 하위 폴더 (둘 다 정규화된 'a/b/' 또는 ''). folder 가 이미 root 로 시작하면 중복 결합하지 않음 */
export function joinStorageFolder(root: string | null | undefined, folder: string | null | undefined): string {
  const r = root || ''
  const f = folder || ''
  if (r && f && f.startsWith(r)) return f
  return `${r}${f}`
}

/**
 * 같은 kind 내 중복·중첩 폴더 정리 (예: ['logs/', 'logs/2026/'] → ['logs/'])
 * - 빈 문자열('')은 버킷 전체이므로 다른 모든 경로를 포함함
 */
export function collapseNestedFolders(folders: string[]): string[] {
  const unique = Array.from(new Set(folders)).sort((a, b) => a.length - b.length || a.localeCompare(b))
  const out: string[] = []
  for (const dir of unique) {
    if (out.some(parent => parent === '' || dir.startsWith(parent))) continue
    out.push(dir)
  }
  return out
}

/** 줄바꿈 구분 문자열('a/\nb/') → 정규화된 폴더 목록 (중복·같은 kind 내 중첩 제거) */
export function parseStorageFolderList(raw: string | null | undefined): string[] {
  if (raw == null) return []
  const lines = String(raw).split(/\r?\n/)
  const out: string[] = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const norm = normalizeStorageFolder(trimmed)
    if (norm !== null) out.push(norm)
  }
  return collapseNestedFolders(out)
}

/** 폴더 목록 → DB 저장용 줄바꿈 문자열 */
export function formatStorageFolderList(folders: string[]): string {
  return collapseNestedFolders(folders).join('\n')
}

/** 루트 폴더 + 하위 폴더 목록 결합 (rawList 가 비어 있고 allowEmpty 면 빈 배열 반환) */
export function joinStorageFolderList(
  root: string | null | undefined,
  rawList: string | null | undefined,
  options?: { allowEmpty?: boolean }
): string[] {
  const list = parseStorageFolderList(rawList)
  if (list.length === 0) return options?.allowEmpty ? [] : [joinStorageFolder(root, '')]
  return collapseNestedFolders(list.map(f => joinStorageFolder(root, f)))
}

export interface GsyncFolderInfo {
  id?: string | null
  name: string
  kind: string
  category?: string | null
  /** 실제 저장소 상대 경로 (예: 'files/ai/asus', 'photos'). 없으면 name 을 경로로 쓰지 않음 */
  path?: string | null
}

export function classifyGsyncFolderKind(folder: GsyncFolderInfo): StorageFolderKind | null {
  const category = String(folder.category || '').trim().toLowerCase()
  const kind = String(folder.kind || '').trim().toLowerCase()
  const name = String(folder.name || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '')
  const path = String(folder.path || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '')

  // 1순위: category (일반파일 폴더 아래 지정된 카테고리 등)
  if (category) {
    if (category === 'track' || category === 'tracks' || category === 'location' || category === 'gps') return 'track'
    if (category === 'timeline') return 'timeline'
    if (category === 'photo' || category === 'photos' || category === 'image' || category === 'images' || category === 'media') return 'photos'
    if (category === 'message' || category === 'messages' || category === 'memo' || category === 'memos' || category === 'sms' || category === 'expense' || category === 'expenses') return 'memos'
    return null
  }

  // 2순위: kind (카테고리가 없는 일반파일 kind=file/files 는 경로 끝이 track/tracks 일 때만 예외 허용)
  if (kind === 'file' || kind === 'files') {
    if (path === 'track' || path === 'tracks' || path.endsWith('/track') || path.endsWith('/tracks')) return 'track'
    return null
  }
  if (kind === 'track' || kind === 'tracks' || kind === 'location' || kind === 'gps') return 'track'
  if (kind === 'timeline') return 'timeline'
  if (kind === 'photo' || kind === 'photos' || kind === 'image' || kind === 'images' || kind === 'media') return 'photos'
  if (kind === 'message' || kind === 'messages' || kind === 'memo' || kind === 'memos' || kind === 'sms' || kind === 'expense' || kind === 'expenses') return 'memos'

  // 3순위: 폴더명 · 경로 폴백
  if (name === 'track' || name === 'tracks' || name.endsWith('/track') || path === 'track' || path.endsWith('/track')) return 'track'
  if (name === 'timeline' || name.endsWith('/timeline')) return 'timeline'
  if (name === 'photos' || name === 'photo' || name.endsWith('/photos')) return 'photos'
  if (name === 'messages' || name === 'message' || name === 'memos' || name === 'memo'
    || name.endsWith('/messages') || name.endsWith('/message') || name.endsWith('/memos')) return 'memos'
  return null
}

/**
 * gsync 연결 응답의 folders([{ name, kind, category }])에서 GPS 트랙 · 타임라인 · 사진 · 메모 폴더 목록을 자동 식별
 * - 같은 분류에 여러 폴더가 지정되면 모두 수집하고, 같은 분류 내 중첩 폴더는 상위로 합침
 * - 식별된 폴더가 없는 분류는 fallback → 기본값 유지 (track 은 기본 빈 배열)
 */
export function resolveFolderListsFromGsync(
  folders: GsyncFolderInfo[] | null | undefined,
  fallback?: Partial<Record<StorageFolderKind, string | string[]>>,
  rootFolder?: string | null
): Record<StorageFolderKind, string[]> {
  const fallbackList = (kind: StorageFolderKind): string[] => {
    const fb = fallback?.[kind]
    if (Array.isArray(fb) && fb.length > 0) return collapseNestedFolders(fb)
    if (typeof fb === 'string' && fb.trim()) {
      const parsed = parseStorageFolderList(fb)
      if (parsed.length > 0) return parsed
    }
    return DEFAULT_STORAGE_FOLDERS[kind] ? [DEFAULT_STORAGE_FOLDERS[kind]] : []
  }

  const normalizedRoot = rootFolder ? (normalizeStorageFolder(rootFolder) ?? '') : ''
  const collected: Record<StorageFolderKind, string[]> = {
    track: [],
    timeline: [],
    photos: [],
    memos: []
  }
  if (Array.isArray(folders)) {
    for (const item of folders) {
      if (!item || typeof item.name !== 'string') continue
      const target = classifyGsyncFolderKind(item)
      if (!target) continue
      // name 은 표시 이름("사진", "가계부" 등)이므로 실제 경로(path)가 내려온 경우에만 S3 경로로 반영
      const rawPath = typeof item.path === 'string' && item.path.trim() ? item.path : null
      if (!rawPath) continue
      const normalized = normalizeStorageFolder(rawPath)
      if (normalized !== null) {
        // gsync 의 path 가 이미 basePath(rootFolder)를 포함하면 상대 경로로 정리 (예: 'ui/files/timeline/' → 'files/timeline/')
        const relative = normalizedRoot && normalized.startsWith(normalizedRoot)
          ? normalized.slice(normalizedRoot.length)
          : normalized
        collected[target].push(relative)
      }
    }
  }

  return {
    track: collected.track.length ? collapseNestedFolders(collected.track) : fallbackList('track'),
    timeline: collected.timeline.length ? collapseNestedFolders(collected.timeline) : fallbackList('timeline'),
    photos: collected.photos.length ? collapseNestedFolders(collected.photos) : fallbackList('photos'),
    memos: collected.memos.length ? collapseNestedFolders(collected.memos) : fallbackList('memos')
  }
}

/** 하위 호환: 대표 단일 폴더 반환 */
export function resolveFoldersFromGsync(
  folders: GsyncFolderInfo[] | null | undefined,
  fallback?: Partial<Record<StorageFolderKind, string>>
): Record<StorageFolderKind, string> {
  const lists = resolveFolderListsFromGsync(folders, fallback)
  return {
    track: lists.track[0] ?? DEFAULT_STORAGE_FOLDERS.track,
    timeline: lists.timeline[0] ?? DEFAULT_STORAGE_FOLDERS.timeline,
    photos: lists.photos[0] ?? DEFAULT_STORAGE_FOLDERS.photos,
    memos: lists.memos[0] ?? DEFAULT_STORAGE_FOLDERS.memos
  }
}

/**
 * 최장 경로 우선(Longest Prefix Match)으로 객체 키가 속한 폴더 분류를 판별
 * - 상위 폴더(예: logs/ = memos) 아래 다른 카테고리 서브폴더(logs/timeline/ = timeline)가 중첩돼도
 *   더 구체적인(긴) 경로가 우선함
 */
export function matchStorageFolderKind(
  key: string,
  folderLists: Partial<Record<StorageFolderKind, string | string[]>>
): StorageFolderKind | null {
  const normalizedKey = key.replace(/^\/+/, '')
  const entries: { kind: StorageFolderKind, prefix: string }[] = []
  for (const kind of STORAGE_FOLDER_KINDS) {
    const raw = folderLists[kind]
    const list = Array.isArray(raw) ? raw : (raw ? [raw] : [])
    for (const item of list) {
      const prefix = item.replace(/^\/+/, '')
      entries.push({ kind, prefix })
    }
  }
  // 경로가 긴 것(구체적인 서브폴더)부터 매칭
  entries.sort((a, b) => b.prefix.length - a.prefix.length)
  for (const entry of entries) {
    if (!entry.prefix || normalizedKey.startsWith(entry.prefix)) {
      return entry.kind
    }
  }
  return null
}

/** 객체 키가 targetKind 의 소유인지 확인 (중첩된 다른 카테고리 서브폴더 파일 제외용) */
export function isOwnedByFolderKind(
  key: string,
  targetKind: StorageFolderKind,
  folderLists: Partial<Record<StorageFolderKind, string | string[]>>
): boolean {
  return matchStorageFolderKind(key, folderLists) === targetKind
}

/**
 * 메모 JSON 안의 첨부 파일 key 를 버킷 전체 경로로 정규화
 * - 이미 rootFolder 또는 memosFolder 로 시작하면 그대로 사용
 * - 'files/...' 같은 메모 폴더 상대 경로면 memosFolder 를 앞에 붙임
 * - 그 외 rootFolder 가 있고 rootFolder 로 시작하지 않으면 rootFolder 를 앞에 붙임
 */
export function resolveMemoAttachmentKey(rawKey: string, rootFolder: string, memosFolder: string): string {
  const key = rawKey.trim().replace(/^\/+/, '')
  if (!key) return ''
  if (memosFolder && key.startsWith(memosFolder)) return key
  if (rootFolder && key.startsWith(rootFolder)) return key
  if (key.startsWith('files/')) return `${memosFolder}${key}`
  return rootFolder ? `${rootFolder}${key}` : key
}

/** https 주소만 (끝 / 제거). 잘못되면 null */
export function normalizeStorageEndpoint(raw: unknown): string | null {
  const value = String(raw ?? '').trim().replace(/\/+$/, '')
  if (!/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(value)) return null
  return value
}

export type MemoObjectKind = 'item' | 'daily'

/**
 * 메모 객체 키의 첫 번째 서브폴더 이름 추출 (예: pay, memo, others, work 등)
 * - 첨부 전용 폴더(files/)와 연도 폴더(2026/)는 서브폴더 분류 대상이 아니므로 null
 */
export function extractMemoSubfolder(key: string, folder: string): string | null {
  if (!key.startsWith(folder)) return null
  const rest = key.slice(folder.length).replace(/^\/+/, '')
  const slashIdx = rest.indexOf('/')
  if (slashIdx <= 0) return null
  const first = rest.slice(0, slashIdx).trim().toLowerCase()
  if (!first || first === 'files' || /^\d{4}$/.test(first)) return null
  return first.slice(0, 40)
}

/** 메모 폴더 안의 객체가 건별(json)인지 목록(jsonl)인지. 첨부 서브폴더(files/) · 사진 등은 null */
export function classifyMemoObjectKey(key: string, folder: string): MemoObjectKind | null {
  if (!key.startsWith(folder)) return null
  const rest = key.slice(folder.length).replace(/^\/+/, '')
  if (!rest || rest.endsWith('/')) return null
  if (/^(?:.*\/)?files\//i.test(rest)) return null
  if (/\.jsonl$/i.test(rest)) return 'daily'
  if (/\.json$/i.test(rest)) return 'item'
  return null
}

export interface StoredMemoAttachment {
  type: 'photo' | 'file'
  key: string
  size: number
}

/** gsync StoredMessage · gtrace MemoLogWriter 공용 모양 */
export interface StoredMemo {
  id: string
  channel: string
  app: string | null
  sender: string | null
  title: string | null
  text: string
  sentAt: string | null
  receivedAt: string
  source: string | null
  location: { latitude: number, longitude: number } | null
  attachments: StoredMemoAttachment[]
  /** GTrace 등에서 사전 파싱해 기록한 금액 (원) */
  amount?: number | null
  /** GTrace 등에서 기록한 명시적 저장 서브폴더 */
  folder?: string | null
  /** GTrace 등에서 기록한 카테고리 */
  category?: string | null
}

function str(v: unknown, max = 200): string | null {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
}

/** 한 건 JSON 객체 → StoredMemo. 필수 값(id · 시각 · title/text/첨부 중 하나)이 없으면 null */
export function toStoredMemo(raw: unknown): StoredMemo | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const id = str(o.id, 100)
  const receivedAt = str(o.receivedAt, 40) || str(o.createdAt, 40) || str(o.sentAt, 40) || str(o.timestamp, 40) || str(o.time, 40)
  if (!id || id.includes('..') || !/^[\w.-]+$/.test(id) || !receivedAt || Number.isNaN(Date.parse(receivedAt))) return null
  const attachments: StoredMemoAttachment[] = Array.isArray(o.attachments)
    ? o.attachments.flatMap((a) => {
        if (!a || typeof a !== 'object') return []
        const att = a as Record<string, unknown>
        const key = str(att.key, 500)
        if (!key || key.includes('..')) return []
        return [{ type: att.type === 'photo' ? 'photo' as const : 'file' as const, key, size: Number(att.size) || 0 }]
      })
    : []
  const title = str(o.title)
  const text = typeof o.text === 'string' ? o.text.slice(0, 5000) : ''
  if (!text.trim() && !title && !attachments.length) return null
  const loc = o.location as Record<string, unknown> | null | undefined
  const lat = Number(loc?.latitude)
  const lng = Number(loc?.longitude)
  const rawAmt = o.amount !== null && o.amount !== undefined && o.amount !== '' ? Number(o.amount) : null
  const amount = rawAmt !== null && Number.isFinite(rawAmt) && rawAmt !== 0 ? rawAmt : null
  return {
    id,
    channel: str(o.channel, 20) || str(o.source, 20) || 'sms',
    app: str(o.app),
    sender: str(o.sender),
    title,
    text,
    sentAt: str(o.sentAt, 40),
    receivedAt,
    source: str(o.source),
    location: loc && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { latitude: lat, longitude: lng }
      : null,
    attachments,
    amount,
    folder: str(o.folder, 40),
    category: str(o.category, 40)
  }
}

export interface ParsedDraftMarkdown {
  title: string
  content: string
  weather: string
  mood: string
  tags: string
}

/** 저장소 drafts/YYYY-MM-DD.md (YAML 프론트매터 선택) 파싱 */
export function parseDraftMarkdown(raw: string): ParsedDraftMarkdown {
  const text = (raw || '').replace(/^\uFEFF/, '')
  let title = ''
  let weather = 'sunny'
  let mood = 'good'
  let tags = ''
  let body = text

  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (fmMatch) {
    const fm = fmMatch[1] || ''
    body = fmMatch[2] || ''
    for (const line of fm.split(/\r?\n/)) {
      const m = line.match(/^([a-zA-Z_]+)\s*:\s*(.*)$/)
      if (!m) continue
      const key = m[1]!.toLowerCase()
      const val = m[2]!.trim().replace(/^['"]|['"]$/g, '')
      if (key === 'title' && val) title = val
      else if (key === 'weather' && val) weather = val
      else if (key === 'mood' && val) mood = val
      else if (key === 'tags' && val) tags = val.replace(/^\[|\]$/g, '').replace(/['"]/g, '').trim()
    }
  }

  return {
    title,
    content: body.trim(),
    weather,
    mood,
    tags
  }
}

/** jsonl 본문 → 건들 (깨진 줄은 건너뜀) */
export function parseMemoJsonl(text: string): StoredMemo[] {
  const out: StoredMemo[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const memo = toStoredMemo(JSON.parse(line))
      if (memo) out.push(memo)
    } catch { /* 깨진 줄 */ }
  }
  return out
}

/** ISO 시각 → 한국 시각 'YYYY-MM-DDTHH:mm:ss' (타임라인 timestamp 형식) */
export function toKstLocal(iso: string): string {
  const ms = Date.parse(iso)
  return new Date((Number.isFinite(ms) ? ms : Date.now()) + 9 * 3600_000).toISOString().slice(0, 19)
}

export interface StoredTrackPoint {
  externalId: string
  timestamp: string
  lat: number
  lng: number
  accuracy: number | null
  altitude: number | null
  speed: number | null
  battery: number | null
  deviceId: string
  rawJson: string
}

/**
 * GSync 위치 트랙 JSONL(LocationLog.kt) 파싱
 * - 한 줄 예: {"id":"a1b2c3d4-1766761800000","time":"2026-12-26T15:10:00Z","lat":37.566512,"lng":126.978012,"acc":15,"alt":42,"speed":4,"battery":85}
 */
export function parseGsyncTrackJsonl(text: string, fallbackDevice = 'gsync'): StoredTrackPoint[] {
  const out: StoredTrackPoint[] = []
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const o = JSON.parse(trimmed) as Record<string, unknown>
      if (!o || typeof o !== 'object' || Array.isArray(o)) continue
      const lat = Number(o.lat)
      const lng = Number(o.lng ?? o.lon)
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) continue
      const rawTime = typeof o.time === 'string' ? o.time.trim() : (typeof o.timestamp === 'string' ? o.timestamp.trim() : '')
      const ms = rawTime ? Date.parse(rawTime) : Number(o.tst)
      if (!Number.isFinite(ms)) continue
      const timestamp = new Date(ms < 1e12 ? ms * 1000 : ms).toISOString()
      const rawId = typeof o.id === 'string' ? o.id.trim().slice(0, 120) : ''
      const deviceFromId = rawId && rawId.includes('-') ? rawId.slice(0, rawId.lastIndexOf('-')) : ''
      const deviceId = (typeof o.device === 'string' && o.device.trim()) || deviceFromId || fallbackDevice
      const externalId = rawId || `${deviceId}-${ms}`
      const numOrNull = (v: unknown) => {
        if (v === null || v === undefined || v === '') return null
        const n = Number(v)
        return Number.isFinite(n) ? n : null
      }
      out.push({
        externalId,
        timestamp,
        lat,
        lng,
        accuracy: numOrNull(o.acc ?? o.accuracy),
        altitude: numOrNull(o.alt ?? o.altitude),
        speed: numOrNull(o.speed ?? o.vel),
        battery: numOrNull(o.battery ?? o.batt),
        deviceId,
        rawJson: trimmed
      })
    } catch { /* 깨진 줄 건너뜀 */ }
  }
  return out
}

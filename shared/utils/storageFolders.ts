/**
 * 개인 저장소(S3 호환 · R2) 폴더 규칙. 순수 함수만 (tests/ 에서 바로 불러 씀)
 * - 메모 폴더 형식은 gsync 의 메시지 받는 곳과 같음:
 *   {폴더}/2026/12/22/131536-<id>.json   받을 때 한 건 (다음 날 합친 뒤 지워짐)
 *   {폴더}/2026/12/2026-12-22.jsonl      다음 날 03:00 에 합친 파일 (한 줄에 한 건)
 *   {폴더}/files/20261222-131536-…       사진 · 파일
 */

export type StorageFolderKind = 'timeline' | 'photos' | 'memos'

export const DEFAULT_STORAGE_FOLDERS: Record<StorageFolderKind, string> = {
  timeline: 'timeline/',
  photos: 'photos/',
  memos: 'messages/'
}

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

/** 루트 폴더 + 하위 폴더 (둘 다 정규화된 'a/b/' 또는 '') */
export function joinStorageFolder(root: string | null | undefined, folder: string | null | undefined): string {
  return `${root || ''}${folder || ''}`
}

/** https 주소만 (끝 / 제거). 잘못되면 null */
export function normalizeStorageEndpoint(raw: unknown): string | null {
  const value = String(raw ?? '').trim().replace(/\/+$/, '')
  if (!/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(value)) return null
  return value
}

export type MemoObjectKind = 'item' | 'daily'

/** 메모 폴더 안의 객체가 한 건(json)인지 하루치(jsonl)인지. 둘 다 아니면 null (files/ 등) */
export function classifyMemoObjectKey(key: string, folder: string): MemoObjectKind | null {
  if (!key.startsWith(folder)) return null
  const rest = key.slice(folder.length)
  if (/^\d{4}\/\d{2}\/\d{2}\/[^/]+\.json$/.test(rest)) return 'item'
  if (/^\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}\.jsonl$/.test(rest)) return 'daily'
  return null
}

export interface StoredMemoAttachment {
  type: 'photo' | 'file'
  key: string
  size: number
}

/** gsync StoredMessage 와 같은 모양 */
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
}

function str(v: unknown, max = 200): string | null {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
}

/** 한 건 JSON 객체 → StoredMemo. 필수 값(id · receivedAt · text 또는 첨부)이 없으면 null */
export function toStoredMemo(raw: unknown): StoredMemo | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const id = str(o.id, 100)
  const receivedAt = str(o.receivedAt, 40)
  if (!id || !/^[\w-]+$/.test(id) || !receivedAt || Number.isNaN(Date.parse(receivedAt))) return null
  const attachments: StoredMemoAttachment[] = Array.isArray(o.attachments)
    ? o.attachments.flatMap((a) => {
        if (!a || typeof a !== 'object') return []
        const att = a as Record<string, unknown>
        const key = str(att.key, 500)
        if (!key || key.includes('..')) return []
        return [{ type: att.type === 'photo' ? 'photo' as const : 'file' as const, key, size: Number(att.size) || 0 }]
      })
    : []
  const text = typeof o.text === 'string' ? o.text.slice(0, 5000) : ''
  if (!text.trim() && !attachments.length) return null
  const loc = o.location as Record<string, unknown> | null | undefined
  const lat = Number(loc?.latitude)
  const lng = Number(loc?.longitude)
  return {
    id,
    channel: str(o.channel, 20) || 'sms',
    app: str(o.app),
    sender: str(o.sender),
    title: str(o.title),
    text,
    sentAt: str(o.sentAt, 40),
    receivedAt,
    source: str(o.source),
    location: loc && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { latitude: lat, longitude: lng }
      : null,
    attachments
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

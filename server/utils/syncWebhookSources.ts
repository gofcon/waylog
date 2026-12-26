import { classifyGsyncFolderKind, matchStorageFolderKind, type GsyncFolderInfo, type StorageFolderKind } from '../../shared/utils/storageFolders.ts'

/** 동기화 웹훅이 실행할 수 있는 작업 (실행 순서: 트랙 적재 → GPS 정제 → 타임라인 → 사진 → 메모) */
export const SYNC_WEBHOOK_SOURCES = ['track', 'gps', 'timeline', 'photos', 'memos'] as const
export type SyncWebhookSource = typeof SYNC_WEBHOOK_SOURCES[number]

const isSource = (value: string): value is SyncWebhookSource =>
  (SYNC_WEBHOOK_SOURCES as readonly string[]).includes(value)

const inOrder = (sources: Iterable<SyncWebhookSource>) => {
  const set = new Set(sources)
  return SYNC_WEBHOOK_SOURCES.filter(s => set.has(s))
}

/** 저장된 대기 목록("gps,photos,") → 실행 순서대로 */
export function parsePendingSources(pending?: string | null): SyncWebhookSource[] {
  return inOrder((pending || '').split(',').filter(isSource))
}

/** S3 호환 알림({ Records: [{ s3: { object: { key } } }] }), R2 알림({ object: { key } }), gsync 알림({ objects: [{ key }] }), { key } 의 파일 경로 */
function extractObjectKeys(body: unknown): string[] {
  if (!body || typeof body !== 'object') return []
  const { key, object, objects, Records } = body as { key?: unknown, object?: { key?: unknown }, objects?: unknown, Records?: unknown }
  const records = Array.isArray(Records) ? Records.map(r => r?.s3?.object?.key) : []
  const listed = Array.isArray(objects) ? objects.map(o => o?.key) : []
  return [key, object?.key, ...records, ...listed].filter((k): k is string => typeof k === 'string')
}

const TEST_EVENT_RE = /(?:^|[.:_-])(?:ping|test)$|(?:^|[.:_-])test[._-]?(?:event|notification|webhook|message)$/i

/**
 * 웹훅을 등록할 때 앱이 보내는 시험 알림인지
 * - ?test=1, { test: true }, GitHub 의 X-GitHub-Event: ping
 * - 이벤트 이름이 test·ping·webhook.test·s3:TestEvent·test_notification 같은 경우
 */
export function isTestNotification(queryTest: unknown, githubEvent: string | undefined, body: unknown): boolean {
  if (queryTest === '' || queryTest === '1' || queryTest === 'true' || githubEvent === 'ping') return true
  if (!body || typeof body !== 'object') return false
  const data = body as Record<string, unknown>
  if (data.test === true) return true
  return ['event', 'Event', 'type', 'action', 'eventType', 'event_type'].some((key) => {
    const value = data[key]
    return typeof value === 'string' && TEST_EVENT_RE.test(value.trim())
  })
}

function hasAnyFolder(folders?: Partial<Record<StorageFolderKind, string | string[]>>): boolean {
  if (!folders) return false
  return (['track', 'timeline', 'photos', 'memos'] as const).some((k) => {
    const v = folders[k]
    return Array.isArray(v) ? v.some(Boolean) : Boolean(v)
  })
}

function extractWebhookFolder(body: unknown): GsyncFolderInfo | null {
  if (!body || typeof body !== 'object') return null
  const folder = (body as { folder?: unknown }).folder
  if (!folder || typeof folder !== 'object' || Array.isArray(folder)) return null
  const f = folder as Record<string, unknown>
  if (typeof f.kind !== 'string' && typeof f.category !== 'string') return null
  return {
    id: typeof f.id === 'string' ? f.id : null,
    name: typeof f.name === 'string' ? f.name : '',
    kind: typeof f.kind === 'string' ? f.kind : '',
    category: typeof f.category === 'string' ? f.category : null,
    path: typeof f.path === 'string' ? f.path : null
  }
}

/**
 * 웹훅 요청이 무엇을 동기화할지 결정
 * 1. ?source=gps|photos|timeline|memos (쉼표로 여러 개, 모르는 값이면 null)
 * 2. gsync 알림 본문에 folder({ kind, category, path })가 있으면 그 분류를 최우선 적용 (미지원 category/일반파일은 [])
 * 3. 본문에 파일 경로가 있으면:
 *    - 사용자 저장소 폴더(folders)가 주어지면 최장 경로 우선(Longest Prefix Match)으로 식별 (미지원 폴더 파일만 있으면 [])
 *    - 폴더 정보가 없으면 경로 · 확장자로 판단
 *      (gsync 메모 형식: …/2026/12/22/131536-id.json, …/2026/12/2026-12-22.jsonl, …/files/… → 메모)
 * 4. 알 수 없으면 전부
 */
export function resolveSyncWebhookSources(
  querySource: unknown,
  body: unknown,
  folders?: Partial<Record<StorageFolderKind, string | string[]>>
): SyncWebhookSource[] | null {
  const requested = (typeof querySource === 'string' ? querySource : '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  if (requested.length > 0 && !requested.includes('all')) {
    return requested.every(isSource) ? inOrder(requested as SyncWebhookSource[]) : null
  }
  if (requested.length === 0) {
    const webhookFolder = extractWebhookFolder(body)
    if (webhookFolder) {
      const fromFolder = classifyGsyncFolderKind(webhookFolder)
      return fromFolder ? [fromFolder] : []
    }
    const keys = extractObjectKeys(body)
    if (keys.length > 0) {
      const hasFolderConfig = hasAnyFolder(folders)
      const fromKeys = keys.flatMap((key): SyncWebhookSource[] => {
        if (hasFolderConfig && folders) {
          const matched = matchStorageFolderKind(key, folders)
          return matched ? [matched] : []
        }
        if (/\.jsonl$/i.test(key) || /\/\d{4}\/\d{2}\/\d{2}\/[^/]+\.json$/.test(key) || /(?:^|\/)files\//.test(key)) return ['memos']
        if (/\.(?:jpe?g|png|webp|gif|heic|heif)$/i.test(key)) return ['photos']
        return /\.json$/i.test(key) ? ['timeline'] : []
      })
      if (fromKeys.length > 0) return inOrder(fromKeys)
      // 사용자 폴더 설정이 있는데 알림된 키가 모두 다른 폴더(예: 일반폴더)면 무시
      if (hasFolderConfig) return []
    }
  }
  return [...SYNC_WEBHOOK_SOURCES]
}

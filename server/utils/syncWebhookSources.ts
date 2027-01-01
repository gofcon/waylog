import { isAppPlaceFile } from '../../shared/utils/placeSync.ts'
import { matchStorageFolderKind, type StorageFolderKind } from '../../shared/utils/storageFolders.ts'

/** 동기화 웹훅이 실행할 수 있는 작업 (실행 순서: 장소 맞추기 → 앱의 동선 → GPS 좌표 → 메시지) */
export const SYNC_WEBHOOK_SOURCES = ['places', 'trace', 'track', 'memos'] as const
export type SyncWebhookSource = typeof SYNC_WEBHOOK_SOURCES[number]

const isSource = (value: string): value is SyncWebhookSource =>
  (SYNC_WEBHOOK_SOURCES as readonly string[]).includes(value)

const inOrder = (sources: Iterable<SyncWebhookSource>) => {
  const set = new Set(sources)
  return SYNC_WEBHOOK_SOURCES.filter(s => set.has(s))
}

/** 저장된 대기 목록("trace,memos,") → 실행 순서대로 */
export function parsePendingSources(pending?: string | null): SyncWebhookSource[] {
  return inOrder((pending || '').split(',').filter(isSource))
}

/** S3 호환 알림({ Records: [{ s3: { object: { key } } }] }), R2 알림({ object: { key } }), { objects: [{ key }] }, { key } 의 파일 경로 */
function extractObjectKeys(body: unknown): string[] {
  if (!body || typeof body !== 'object') return []
  const { key, object, objects, Records } = body as { key?: unknown, object?: { key?: unknown }, objects?: unknown, Records?: unknown }
  const records = Array.isArray(Records) ? Records.map(r => r?.s3?.object?.key) : []
  const listed = Array.isArray(objects) ? objects.map(o => o?.key) : []
  return [key, object?.key, ...records, ...listed].filter((k): k is string => typeof k === 'string')
}

const IMAGE_RE = /\.(?:jpe?g|png|webp|gif|heic|heif)$/i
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

/**
 * 웹훅 요청이 무엇을 동기화할지 결정
 * 1. ?source=places|trace|track|memos (쉼표로 여러 개, 모르는 값이면 null). photos 는 앱의 동선에 들어 있어 trace 와 같음
 * 2. 본문에 파일 경로가 있으면:
 *    - 사용자 저장소 폴더(folders)가 주어지면 최장 경로 우선(Longest Prefix Match)으로 식별 (미지원 폴더 파일만 있으면 [])
 *    - 폴더 정보가 없으면 경로 · 확장자로 판단
 *      (메모 형식: …/2026/12/22/131536-id.json, …/2026/12/2026-12-22.jsonl, …/files/… → 메모)
 *    - 장소 파일은 앱이 쓴 것만 봄. GDiary 가 쓴 glog.json 의 알림으로 되풀이되지 않게 함
 * 3. 알 수 없으면 전부
 */
export function resolveSyncWebhookSources(
  querySource: unknown,
  body: unknown,
  folders?: Partial<Record<StorageFolderKind, string | string[]>>,
  placesFolder?: string,
  traceFolder?: string
): SyncWebhookSource[] | null {
  const requested = (typeof querySource === 'string' ? querySource : '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  if (requested.length > 0 && !requested.includes('all')) {
    // gps 는 예전 이름: 앱이 올린 좌표만 읽음
    const sources = requested.map(s => s === 'photos' ? 'trace' : s === 'gps' ? 'track' : s)
    return sources.every(isSource) ? inOrder(sources) : null
  }
  if (requested.length === 0) {
    const keys = extractObjectKeys(body)
    if (keys.length > 0) {
      const hasFolderConfig = hasAnyFolder(folders)
      const fromKeys = keys.flatMap((key): SyncWebhookSource[] => {
        if (placesFolder && key.startsWith(placesFolder)) return isAppPlaceFile(key, placesFolder) ? ['places'] : []
        if (traceFolder && key.startsWith(traceFolder)) return ['trace']
        if (hasFolderConfig && folders) {
          const matched = matchStorageFolderKind(key, folders)
          return matched && matched !== 'photos' && matched !== 'timeline' ? [matched] : []
        }
        if (/(?:^|\/)trace\/\d{4}\//.test(key)) return ['trace']
        if (/\.jsonl$/i.test(key) || /\/\d{4}\/\d{2}\/\d{2}\/[^/]+\.json$/.test(key) || /(?:^|\/)files\//.test(key)) return ['memos']
        return []
      })
      if (fromKeys.length > 0) return inOrder(fromKeys)
      // 다른 폴더의 파일이나 사진만 올라온 알림은 할 일이 없음 (사진은 앱의 동선에 적혀 옴)
      if (hasFolderConfig || keys.every(key => IMAGE_RE.test(key))) return []
    }
  }
  return [...SYNC_WEBHOOK_SOURCES]
}

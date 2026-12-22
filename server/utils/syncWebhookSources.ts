/** 동기화 웹훅이 실행할 수 있는 작업 (실행 순서: 장소가 먼저 있어야 사진이 연결됨) */
export const SYNC_WEBHOOK_SOURCES = ['gps', 'timeline', 'photos', 'memos'] as const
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

/**
 * 웹훅 요청이 무엇을 동기화할지 결정
 * 1. ?source=gps|photos|timeline|memos (쉼표로 여러 개, 모르는 값이면 null)
 * 2. 본문에 파일 경로가 있으면 경로 · 확장자로 판단
 *    (gsync 메모 형식: …/2026/12/22/131536-id.json, …/2026/12/2026-12-22.jsonl, …/files/… → 메모)
 * 3. 알 수 없으면 전부
 */
export function resolveSyncWebhookSources(querySource: unknown, body: unknown): SyncWebhookSource[] | null {
  const requested = (typeof querySource === 'string' ? querySource : '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  if (requested.length > 0 && !requested.includes('all')) {
    return requested.every(isSource) ? inOrder(requested as SyncWebhookSource[]) : null
  }
  if (requested.length === 0) {
    const fromKeys = extractObjectKeys(body).flatMap((key): SyncWebhookSource[] => {
      if (/\.jsonl$/i.test(key) || /\/\d{4}\/\d{2}\/\d{2}\/[^/]+\.json$/.test(key) || /(?:^|\/)files\//.test(key)) return ['memos']
      if (/\.(?:jpe?g|png|webp|gif|heic|heif)$/i.test(key)) return ['photos']
      return /\.json$/i.test(key) ? ['timeline'] : []
    })
    if (fromKeys.length > 0) return inOrder(fromKeys)
  }
  return [...SYNC_WEBHOOK_SOURCES]
}

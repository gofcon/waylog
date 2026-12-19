/** 동기화 웹훅이 실행할 수 있는 작업 (실행 순서: 장소가 먼저 있어야 사진이 연결됨) */
export const SYNC_WEBHOOK_SOURCES = ['gps', 'timeline', 'photos'] as const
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

/** S3 호환 알림({ Records: [{ s3: { object: { key } } }] }), R2 알림({ object: { key } }), { key } 의 파일 경로 */
function extractObjectKeys(body: unknown): string[] {
  if (!body || typeof body !== 'object') return []
  const { key, object, Records } = body as { key?: unknown, object?: { key?: unknown }, Records?: unknown }
  const records = Array.isArray(Records) ? Records.map(r => r?.s3?.object?.key) : []
  return [key, object?.key, ...records].filter((k): k is string => typeof k === 'string')
}

/**
 * 웹훅 요청이 무엇을 동기화할지 결정
 * 1. ?source=gps|photos|timeline (쉼표로 여러 개, 모르는 값이면 null)
 * 2. 본문에 파일 경로가 있으면 확장자로 판단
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
      if (/\.(?:jpe?g|png|webp|gif)$/i.test(key)) return ['photos']
      return /\.json$/i.test(key) ? ['timeline'] : []
    })
    if (fromKeys.length > 0) return inOrder(fromKeys)
  }
  return [...SYNC_WEBHOOK_SOURCES]
}

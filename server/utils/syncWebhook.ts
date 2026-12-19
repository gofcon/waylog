import { relaySyncSchema } from '#shared/schemas/settings'
import { scanS3PhotosSchema } from '#shared/schemas/photos'
import type { SyncWebhookResults, SyncWebhookState, SyncWebhookStepResult } from '#shared/types/domain'
import type { WaylogDb } from './db'
import { syncGpsPoints } from './gpsSync'
import { scanUserS3Photos } from './photoS3Scan'
import { getS3Config } from './s3Client'
import { parsePendingSources, type SyncWebhookSource } from './syncWebhookSources'
import { syncTimelineFromStorage } from './timelineStorageSync'

/** 실행 중 표시가 이 시간을 넘기면 중단된 것으로 보고 다음 요청이 이어받음 */
const LEASE_MS = 5 * 60 * 1000
/** 좌표가 올 때마다 다시 계산하면 방문이 잘게 나뉘므로 GPS 는 모아서 처리 */
const GPS_MIN_INTERVAL_MS = 10 * 60 * 1000
const TIMELINE_DAYS = 7
const TIMELINE_CHUNK = 200
const MAX_ROUNDS = 5

export interface SyncWebhookRow {
  user_id: string
  token: string
  enabled: number
  last_received_at?: string | null
  received_count?: number | null
  last_result?: string | null
}

export function toSyncWebhookState(row?: SyncWebhookRow | null): SyncWebhookState {
  let lastResult: SyncWebhookResults | null = null
  try {
    lastResult = row?.last_result ? JSON.parse(row.last_result) : null
  } catch { /* ignore */ }
  return {
    configured: Boolean(row?.token),
    token: row?.token || '',
    enabled: Number(row?.enabled) === 1,
    lastReceivedAt: row?.last_received_at ? `${row.last_received_at.replace(' ', 'T')}Z` : null,
    receivedCount: Number(row?.received_count || 0),
    lastResult
  }
}

async function runSource(db: WaylogDb, userId: string, source: SyncWebhookSource): Promise<SyncWebhookStepResult> {
  if (source === 'gps') {
    const res = await syncGpsPoints(relaySyncSchema.parse({}), { userId })
    return { status: 'ok', count: (res.eventsCreated || 0) + (res.eventsUpdated || 0) }
  }
  if (!getS3Config()) return { status: 'skipped' }

  if (source === 'photos') {
    const res = await scanUserS3Photos(userId, scanS3PhotosSchema.parse({}))
    return { status: 'ok', count: res.newlyLinkedCount }
  }

  const user = await db.get<{ email: string | null }>('SELECT email FROM user WHERE id = ?', [userId])
  let count = 0
  let offset = 0
  for (let hasMore = true; hasMore;) {
    const res = await syncTimelineFromStorage(
      { userId, userEmail: user?.email },
      { days: TIMELINE_DAYS, offset, limit: TIMELINE_CHUNK }
    )
    count += res.importedCount
    offset = res.nextOffset
    hasMore = res.hasMore
  }
  return { status: 'ok', count }
}

async function runSourceSafely(db: WaylogDb, userId: string, source: SyncWebhookSource): Promise<SyncWebhookStepResult> {
  try {
    return await runSource(db, userId, source)
  } catch (err: unknown) {
    // 타임라인 파일을 올리지 않는 사용자는 파일이 없는 것이 정상
    if (source === 'timeline' && (err as { statusCode?: number })?.statusCode === 404) return { status: 'skipped' }
    console.warn(`[sync webhook] ${source} 실패:`, getErrorMessage(err))
    return { status: 'failed' }
  }
}

/**
 * 웹훅 요청 처리: 할 일을 대기 목록에 적고, 이미 실행 중이 아니면 바로 실행
 * - 사진 여러 장의 알림이 한꺼번에 와도 동시에 실행되지 않고(사진 중복 연결 방지), 실행 중인 쪽이 이어서 처리
 * @returns 이미 실행 중이면 null
 */
export async function processSyncWebhook(
  db: WaylogDb,
  userId: string,
  sources: SyncWebhookSource[]
): Promise<SyncWebhookResults | null> {
  await db.run(
    `UPDATE user_sync_webhooks
     SET pending = pending || ?, last_received_at = CURRENT_TIMESTAMP, received_count = received_count + 1
     WHERE user_id = ?`,
    [`${sources.join(',')},`, userId]
  )

  let results: SyncWebhookResults | null = null
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const now = Date.now()
    const claimed = await db.run(
      'UPDATE user_sync_webhooks SET lease_until = ? WHERE user_id = ? AND lease_until < ?',
      [now + LEASE_MS, userId, now]
    )
    if (claimed.changes === 0) break

    let hasWork: boolean
    try {
      const row = await db.get<{ pending: string, last_gps_at: number }>(
        'SELECT pending, last_gps_at FROM user_sync_webhooks WHERE user_id = ?',
        [userId]
      )
      const pending = parsePendingSources(row?.pending)
      const gpsTooSoon = now - Number(row?.last_gps_at || 0) < GPS_MIN_INTERVAL_MS
      const runnable = pending.filter(s => s !== 'gps' || !gpsTooSoon)
      const waitingGps = pending.includes('gps') && gpsTooSoon
      hasWork = runnable.length > 0

      results ||= {}
      if (waitingGps && !results.gps) results.gps = { status: 'waiting' }
      if (hasWork) {
        // 읽은 만큼만 지움: 그 사이 새로 들어온 알림은 뒤에 남아 다음 차례에 처리
        await db.run(
          `UPDATE user_sync_webhooks SET pending = ? || SUBSTR(pending, ?), last_gps_at = ? WHERE user_id = ?`,
          [
            waitingGps ? 'gps,' : '',
            (row?.pending.length || 0) + 1,
            runnable.includes('gps') ? now : Number(row?.last_gps_at || 0),
            userId
          ]
        )
        for (const source of runnable) results[source] = await runSourceSafely(db, userId, source)
      }
    } finally {
      await db.run(
        'UPDATE user_sync_webhooks SET lease_until = 0, last_result = COALESCE(?, last_result) WHERE user_id = ?',
        [results && Object.keys(results).length > 0 ? JSON.stringify(results) : null, userId]
      )
    }
    if (!hasWork) break
  }
  return results
}

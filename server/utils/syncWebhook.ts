import { relaySyncSchema } from '#shared/schemas/settings'
import { scanS3PhotosSchema } from '#shared/schemas/photos'
import type { SyncWebhookResults, SyncWebhookState, SyncWebhookStepResult } from '#shared/types/domain'
import type { WaylogDb } from './db'
import { syncGpsPoints } from './gpsSync'
import { scanUserS3Photos } from './photoS3Scan'
import { syncPlaceFiles } from './placeFileSync'
import { syncMemosFromStorage } from './memoStorageSync'
import { parsePendingSources, type SyncWebhookSource } from './syncWebhookSources'
import { syncTimelineFromStorage } from './timelineStorageSync'
import { syncTrackFromStorage } from './trackStorageSync'
import { getUserStorageRow } from './userStorage'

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
  lease_until?: number | null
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
    running: Number(row?.lease_until || 0) > Date.now(),
    lastResult
  }
}

async function runSource(db: WaylogDb, userId: string, source: SyncWebhookSource): Promise<SyncWebhookStepResult> {
  if (source === 'gps') {
    const res = await syncGpsPoints(relaySyncSchema.parse({}), { userId })
    return { status: 'ok', count: (res.eventsCreated || 0) + (res.eventsUpdated || 0) }
  }
  // 개인 저장소가 없으면 건너뜀
  if (!(await getUserStorageRow(db, userId))) return { status: 'skipped' }

  if (source === 'places') {
    const res = await syncPlaceFiles(db, userId)
    return res.status === 'admin' || res.status === 'noStorage'
      ? { status: 'skipped' }
      : { status: 'ok', count: res.added + res.updated + res.removed + res.merged + res.groups }
  }

  if (source === 'track') {
    const res = await syncTrackFromStorage(db, userId, { runGpsSync: true })
    return { status: 'ok', count: res.insertedPoints }
  }

  if (source === 'memos') {
    const res = await syncMemosFromStorage(db, userId)
    return { status: 'ok', count: res.importedCount }
  }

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
    console.warn(`[sync webhook] ${source} 실패:`, getErrorMessage(err))
    return { status: 'failed' }
  }
}

/** 시험 알림: 동기화 없이 받은 것만 기록 */
export async function recordSyncWebhookTest(db: WaylogDb, userId: string): Promise<void> {
  await db.run(
    `UPDATE user_sync_webhooks
     SET last_received_at = CURRENT_TIMESTAMP, received_count = received_count + 1, last_result = ?
     WHERE user_id = ?`,
    [JSON.stringify({ test: { status: 'ok' } } satisfies SyncWebhookResults), userId]
  )
}

/** 할 일을 대기 목록에 적음 (응답 전에 저장해 두어, 실행이 끊겨도 다음 알림 때 이어서 처리) */
export async function enqueueSyncWebhook(db: WaylogDb, userId: string, sources: SyncWebhookSource[]): Promise<void> {
  await db.run(
    `UPDATE user_sync_webhooks
     SET pending = pending || ?, last_received_at = CURRENT_TIMESTAMP, received_count = received_count + 1, last_result = NULL
     WHERE user_id = ?`,
    [`${sources.join(',')},`, userId]
  )
}

/**
 * 대기 목록을 실행. 이미 실행 중이면 바로 끝내고 실행 중인 쪽이 이어서 처리
 * (사진 여러 장의 알림이 한꺼번에 와도 동시에 실행되지 않아 사진이 중복 연결되지 않음)
 */
export async function drainSyncWebhook(db: WaylogDb, userId: string): Promise<void> {
  const claimedAt = Date.now()
  const claimed = await db.run(
    'UPDATE user_sync_webhooks SET lease_until = ? WHERE user_id = ? AND lease_until < ?',
    [claimedAt + LEASE_MS, userId, claimedAt]
  )
  if (claimed.changes === 0) return

  const results: SyncWebhookResults = {}
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const row = await db.get<{ pending: string, last_gps_at: number }>(
        'SELECT pending, last_gps_at FROM user_sync_webhooks WHERE user_id = ?',
        [userId]
      )
      if (!row) return
      const now = Date.now()
      const pending = parsePendingSources(row.pending)
      const waitingGps = pending.includes('gps') && now - Number(row.last_gps_at) < GPS_MIN_INTERVAL_MS
      const runnable = pending.filter(s => s !== 'gps' || !waitingGps)
      if (waitingGps && !results.gps) results.gps = { status: 'waiting' }

      if (runnable.length === 0) {
        // 읽은 뒤 새 알림이 들어왔으면 끝내지 않고 한 번 더 확인
        const released = await db.run(
          'UPDATE user_sync_webhooks SET lease_until = 0, last_result = ? WHERE user_id = ? AND pending = ?',
          [JSON.stringify(results), userId, row.pending]
        )
        if (released.changes > 0) return
        continue
      }

      // 읽은 만큼만 지움: 그 사이 새로 들어온 알림은 뒤에 남아 다음 차례에 처리
      await db.run(
        'UPDATE user_sync_webhooks SET pending = ? || SUBSTR(pending, ?), last_gps_at = ?, lease_until = ? WHERE user_id = ?',
        [
          waitingGps ? 'gps,' : '',
          row.pending.length + 1,
          runnable.includes('gps') ? now : Number(row.last_gps_at),
          now + LEASE_MS,
          userId
        ]
      )
      for (const source of runnable) results[source] = await runSourceSafely(db, userId, source)
    }
    await db.run('UPDATE user_sync_webhooks SET last_result = ? WHERE user_id = ?', [JSON.stringify(results), userId])
  } finally {
    await db.run(
      'UPDATE user_sync_webhooks SET lease_until = 0 WHERE user_id = ? AND lease_until >= ?',
      [userId, claimedAt]
    )
  }
}

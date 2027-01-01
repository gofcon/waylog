import type { SyncWebhookResults, SyncWebhookState, SyncWebhookStepResult } from '#shared/types/domain'
import type { GDiaryDb } from './db'
import { syncPlaceFiles } from './placeFileSync'
import { syncMemosFromStorage } from './memoStorageSync'
import { parsePendingSources, type SyncWebhookSource } from './syncWebhookSources'
import { syncTraceFromStorage } from './traceSync'
import { syncTrackFromStorage } from './trackStorageSync'
import { getUserStorageRow } from './userStorage'

/** 실행 중 표시가 이 시간을 넘기면 중단된 것으로 보고 다음 요청이 이어받음 */
const LEASE_MS = 5 * 60 * 1000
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

async function runSource(db: GDiaryDb, userId: string, source: SyncWebhookSource): Promise<SyncWebhookStepResult> {
  // 개인 저장소가 없으면 건너뜀
  if (!(await getUserStorageRow(db, userId))) return { status: 'skipped' }

  if (source === 'places') {
    const res = await syncPlaceFiles(db, userId)
    return res.status === 'admin' || res.status === 'noStorage'
      ? { status: 'skipped' }
      : { status: 'ok', count: res.added + res.updated + res.removed + res.merged + res.groups }
  }

  if (source === 'track') {
    const res = await syncTrackFromStorage(db, userId)
    return { status: 'ok', count: res.insertedPoints }
  }

  if (source === 'memos') {
    const res = await syncMemosFromStorage(db, userId)
    return { status: 'ok', count: res.importedCount }
  }

  const res = await syncTraceFromStorage(db, userId)
  return { status: 'ok', count: res.visitCount }
}

async function runSourceSafely(db: GDiaryDb, userId: string, source: SyncWebhookSource): Promise<SyncWebhookStepResult> {
  try {
    return await runSource(db, userId, source)
  } catch (err: unknown) {
    console.warn(`[sync webhook] ${source} 실패:`, getErrorMessage(err))
    return { status: 'failed' }
  }
}

/** 시험 알림: 동기화 없이 받은 것만 기록 */
export async function recordSyncWebhookTest(db: GDiaryDb, userId: string): Promise<void> {
  await db.run(
    `UPDATE user_sync_webhooks
     SET last_received_at = CURRENT_TIMESTAMP, received_count = received_count + 1, last_result = ?
     WHERE user_id = ?`,
    [JSON.stringify({ test: { status: 'ok' } } satisfies SyncWebhookResults), userId]
  )
}

/** 할 일을 대기 목록에 적음 (응답 전에 저장해 두어, 실행이 끊겨도 다음 알림 때 이어서 처리) */
export async function enqueueSyncWebhook(db: GDiaryDb, userId: string, sources: SyncWebhookSource[]): Promise<void> {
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
export async function drainSyncWebhook(db: GDiaryDb, userId: string): Promise<void> {
  const claimedAt = Date.now()
  const claimed = await db.run(
    'UPDATE user_sync_webhooks SET lease_until = ? WHERE user_id = ? AND lease_until < ?',
    [claimedAt + LEASE_MS, userId, claimedAt]
  )
  if (claimed.changes === 0) return

  const results: SyncWebhookResults = {}
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const row = await db.get<{ pending: string }>(
        'SELECT pending FROM user_sync_webhooks WHERE user_id = ?',
        [userId]
      )
      if (!row) return
      const pending = parsePendingSources(row.pending)

      if (pending.length === 0) {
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
        'UPDATE user_sync_webhooks SET pending = SUBSTR(pending, ?), lease_until = ? WHERE user_id = ?',
        [row.pending.length + 1, Date.now() + LEASE_MS, userId]
      )
      for (const source of pending) results[source] = await runSourceSafely(db, userId, source)
    }
    await db.run('UPDATE user_sync_webhooks SET last_result = ? WHERE user_id = ?', [JSON.stringify(results), userId])
  } finally {
    await db.run(
      'UPDATE user_sync_webhooks SET lease_until = 0 WHERE user_id = ? AND lease_until >= ?',
      [userId, claimedAt]
    )
  }
}

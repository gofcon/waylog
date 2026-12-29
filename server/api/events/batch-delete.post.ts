import type { TimelineEvent } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { removeEventsFromJournalContent } from '../../utils/journalSync'
import { deletePhotosForEventIds } from '../../utils/photoStorage'
import { assertCanModifyEvents, resolveDataScope } from '../../utils/dataScope'
import { resolveJournalOwner, updateJournalContent } from '../../utils/journalStore'
import { writeJournalFilesInBackground } from '../../utils/journalStorage'
import { recordDeletedMemoEventIds } from '../../utils/userStorage'
import { eventIdsBodySchema } from '#shared/schemas/events'
import { readBodyWith } from '../../utils/validation'

const SQLITE_CHUNK_SIZE = 500

export default defineEventHandler(async (event) => {
  const { ids: uniqueIds } = await readBodyWith(event, eventIdsBodySchema)

  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])

  // 대상 이벤트들 조회 (500건 단위 청크 처리)
  const events: TimelineEvent[] = []
  for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
    const placeholders = chunk.map(() => '?').join(',')
    const rows = await db.all<TimelineEvent>(
      `
      SELECT id, journal_date, timestamp, title, custom_title, description, user_id, device_id
      FROM timeline_events
      WHERE id IN (${placeholders})
    `,
      chunk
    )
    events.push(...rows)
  }

  if (events.length === 0) {
    return { success: true, deletedCount: 0, message: '삭제할 이벤트를 찾지 못했습니다.' }
  }

  // 권한이 없는 이벤트가 하나라도 있으면 전체 거부 (부분 삭제 방지)
  await assertCanModifyEvents(db, scope, events)

  // 날짜별 그룹핑
  const eventsByDate = new Map<string, TimelineEvent[]>()
  for (const ev of events) {
    if (!eventsByDate.has(ev.journal_date)) {
      eventsByDate.set(ev.journal_date, [])
    }
    eventsByDate.get(ev.journal_date)!.push(ev)
  }

  // 외부 저장소(S3/로컬 업로드) 파일 정리 (트랜잭션 바깥에서 안전하게 비동기 수행)
  for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
    await deletePhotosForEventIds(db, chunk)
  }

  let deletedCount = 0
  const changedDates: string[] = []

  const owner = await resolveJournalOwner(db, scope.userId)

  await db.transaction(async (tx) => {
    // 1. timeline_events 완전 삭제 (저장소 메모는 다음 날 일별 머지 파일에서 되살아나지 않도록 기록)
    for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
      const placeholders = chunk.map(() => '?').join(',')
      const result = await tx.run(`DELETE FROM timeline_events WHERE id IN (${placeholders})`, chunk)
      await tx.run(`DELETE FROM journal_applied_events WHERE event_id IN (${placeholders})`, chunk)
      deletedCount += result.changes
    }
    const deletedMemoIdsByOwner = new Map<string, string[]>()
    for (const ev of events) {
      if (!ev.id.startsWith('memo_')) continue
      const ownerId = ev.user_id || scope.userId
      if (!ownerId) continue
      const list = deletedMemoIdsByOwner.get(ownerId) || []
      list.push(ev.id)
      deletedMemoIdsByOwner.set(ownerId, list)
    }
    for (const [ownerId, memoIds] of deletedMemoIdsByOwner.entries()) {
      await recordDeletedMemoEventIds(tx, ownerId, memoIds)
    }

    // 2. 본인 일기 본문에서 자동 반영된 라인만 안전하게 제거 (사용자 작성 문장 보호)
    for (const [date, evList] of eventsByDate.entries()) {
      const changed = await updateJournalContent(tx, owner, date, content =>
        content ? removeEventsFromJournalContent(content, evList) : null
      )
      if (changed) changedDates.push(date)
    }
  })
  await writeJournalFilesInBackground(db, scope.userId, changedDates)

  return {
    success: true,
    deletedCount,
    message: `${deletedCount}개 활동 항목이 삭제되었습니다.`
  }
})

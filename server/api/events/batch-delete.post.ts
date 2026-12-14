import type { TimelineEvent } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { removeEventsFromJournalContent } from '../../utils/journalSync'
import { deletePhotosForEventIds } from '../../utils/photoStorage'

const SQLITE_CHUNK_SIZE = 500

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const { ids } = body || {}

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '삭제할 이벤트 ID 배열(ids)이 필요합니다.' })
  }

  const uniqueIds = Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0)))
  if (uniqueIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '유효한 이벤트 ID가 없습니다.' })
  }

  const db = await getDb()

  // 대상 이벤트들 조회 (500건 단위 청크 처리)
  const events: TimelineEvent[] = []
  for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
    const placeholders = chunk.map(() => '?').join(',')
    const rows = await db.all<TimelineEvent>(
      `
      SELECT id, journal_date, timestamp, title, custom_title, description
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

  await db.transaction(async (tx) => {
    // 1. timeline_events 완전 삭제
    for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
      const placeholders = chunk.map(() => '?').join(',')
      const result = await tx.run(`DELETE FROM timeline_events WHERE id IN (${placeholders})`, chunk)
      deletedCount += result.changes
    }

    // 2. 해당 날짜 일기 본문에서 자동 반영된 라인만 안전하게 제거 (사용자 작성 문장 보호)
    for (const [date, evList] of eventsByDate.entries()) {
      const journal = await tx.get<{ content?: string }>('SELECT content FROM journals WHERE date = ?', [date])
      if (journal?.content) {
        const newContent = removeEventsFromJournalContent(journal.content, evList)
        if (newContent !== journal.content) {
          await tx.run('UPDATE journals SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE date = ?', [
            newContent,
            date
          ])
        }
      }
    }
  })

  return {
    success: true,
    deletedCount,
    message: `${deletedCount}개 활동 항목이 삭제되었습니다.`
  }
})

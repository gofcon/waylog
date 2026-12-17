import { assertCanViewEvents, resolveDataScope } from '../../utils/dataScope'
import type { TimelineEvent } from '#shared/types/domain'
import {
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  getEventIdMarker
} from '../../utils/journalSync'
import { markEventsApplied, resolveJournalOwner, updateJournalContent } from '../../utils/journalStore'

const SQLITE_CHUNK_SIZE = 500

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const eventIds = body.eventIds as string[]

  if (!eventIds || !Array.isArray(eventIds) || eventIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '적용할 eventIds 배열이 필요합니다.' })
  }

  const uniqueIds = Array.from(new Set(eventIds.filter((id): id is string => typeof id === 'string' && id.length > 0)))
  if (uniqueIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '유효한 eventIds가 필요합니다.' })
  }

  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])

  // 대상 이벤트들 조회 (500건 단위 청크 처리)
  const events: TimelineEvent[] = []
  for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
    const placeholders = chunk.map(() => '?').join(',')
    const rows = await db.all<TimelineEvent>(
      `
      SELECT * FROM timeline_events
      WHERE id IN (${placeholders})
      ORDER BY timestamp ASC
    `,
      chunk
    )
    events.push(...rows)
  }

  // 일기 반영은 본인 일기에 대한 작업이므로 조회 가능한 기록이면 허용 (조직 공유 방문 기록 포함)
  await assertCanViewEvents(db, scope, events.map(e => e.id))

  events.sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))

  if (events.length === 0) {
    return { success: true, appliedCount: 0, message: '적용할 이벤트를 찾지 못했습니다.' }
  }

  // 날짜별 그룹핑
  const eventsByDate = new Map<string, TimelineEvent[]>()
  for (const ev of events) {
    if (!eventsByDate.has(ev.journal_date)) {
      eventsByDate.set(ev.journal_date, [])
    }
    eventsByDate.get(ev.journal_date)!.push(ev)
  }

  let appliedCount = 0
  const updatedDates: string[] = []

  const owner = await resolveJournalOwner(db, scope.userId)

  await db.transaction(async (tx) => {
    // 1. 본인 기록의 숨김만 복원 (다른 구성원 기록은 수정하지 않음) + 본인 기준 반영 상태 기록
    for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
      const placeholders = chunk.map(() => '?').join(',')
      await tx.run(
        `UPDATE timeline_events SET is_hidden = 0
         WHERE id IN (${placeholders}) AND (user_id = ? ${owner.ownsLegacy ? 'OR user_id IS NULL' : ''})`,
        [...chunk, scope.userId]
      )
    }
    await markEventsApplied(tx, scope.userId, events)

    // 2. 본인 일기 본문에 내용 반영
    for (const [date, evList] of eventsByDate.entries()) {
      await updateJournalContent(
        tx,
        owner,
        date,
        (content) => {
          let addedLines = ''
          for (const ev of evList) {
            if (!content.includes(getEventIdMarker(ev.id)) && !content.includes(ev.id)) {
              addedLines += formatJournalEventLine(ev)
            }
          }
          return addedLines ? appendEventLinesToJournalContent(content, addedLines).trim() : null
        },
        { createIfMissing: true, defaultTitle: `${date} 하루 기록` }
      )
      appliedCount += evList.length
      updatedDates.push(date)
    }
  })

  return {
    success: true,
    appliedCount,
    updatedDates,
    message: `${appliedCount}개의 활동 항목이 해당 일기(${updatedDates.join(', ')})에 반영되었습니다.`
  }
})

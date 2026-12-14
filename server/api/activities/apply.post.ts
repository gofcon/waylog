import type { TimelineEvent } from '#shared/types/domain'
import {
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  getEventIdMarker
} from '../../utils/journalSync'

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

  const db = await getDb()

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

  await db.transaction(async (tx) => {
    // 1. 숨김 복원(is_hidden = 0) 및 반영 상태(is_applied = 1) 기록
    for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
      const placeholders = chunk.map(() => '?').join(',')
      await tx.run(`UPDATE timeline_events SET is_hidden = 0, is_applied = 1 WHERE id IN (${placeholders})`, chunk)
    }

    // 2. 일기 본문에 내용 반영
    for (const [date, evList] of eventsByDate.entries()) {
      const currentJournal = await tx.get<{ content?: string, title?: string }>(
        'SELECT * FROM journals WHERE date = ?',
        [date]
      )
      let content = currentJournal?.content || ''
      const title = currentJournal?.title || `${date} 하루 기록`

      let addedLines = ''
      for (const ev of evList) {
        if (!content.includes(getEventIdMarker(ev.id)) && !content.includes(ev.id)) {
          addedLines += formatJournalEventLine(ev)
        }
        appliedCount++
      }

      if (addedLines) {
        content = appendEventLinesToJournalContent(content, addedLines)
      }

      await tx.run(
        `
        INSERT INTO journals (date, title, content, updated_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(date) DO UPDATE SET
          content = excluded.content,
          updated_at = CURRENT_TIMESTAMP
      `,
        [date, title, content.trim()]
      )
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

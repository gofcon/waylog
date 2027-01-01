import type { GDiaryQueryRunner } from './db'
import { isTraceEventSql, TRACE_ID_PREFIX } from './dataScopeRules'
import { markEventsApplied, updateJournalContent } from './journalStore'
import { appendEventLinesToJournalContent, formatJournalEventLine, hasEventInJournalContent } from './journalSync'

export interface ReflectableVisit {
  id: string
  userId: string
  date: string
  timestamp: string
  title: string
  customTitle?: string | null
  description: string
}

/** 오래 머문 방문을 주인의 일기 본문에 넣음. 이미 있으면 그대로 @returns 본문이 바뀌었는지 */
export async function reflectVisitToJournal(tx: GDiaryQueryRunner, visit: ReflectableVisit): Promise<boolean> {
  const sameKind = `${visit.id.startsWith(TRACE_ID_PREFIX) ? '' : 'NOT '}${isTraceEventSql('timeline_events')}`
  const dayRows = await tx.all<{ id: string, metadata_json: string | null }>(
    `SELECT id, metadata_json FROM timeline_events
     WHERE journal_date = ? AND category = 'location' AND (is_hidden IS NULL OR is_hidden = 0) AND user_id = ? AND ${sameKind}
     ORDER BY timestamp ASC`,
    [visit.date, visit.userId]
  )
  // 이동을 뺀 방문 순번 (지도 · 활동 화면과 같음)
  const visitIds = dayRows.filter((row) => {
    try {
      return !JSON.parse(row.metadata_json || '{}')?.activityType
    } catch {
      return true
    }
  }).map(row => row.id)
  const photoRows = await tx.all<{ id: string, caption: string | null, original_name: string | null }>(
    `SELECT id, caption, original_name FROM event_photos
     WHERE event_id = ? AND (user_id = ? OR user_id IS NULL OR is_shared = 1)
     ORDER BY taken_at ASC, created_at ASC`,
    [visit.id, visit.userId]
  )
  const ev = {
    id: visit.id,
    timestamp: visit.timestamp,
    source: 'gps_tracker',
    category: 'location',
    title: visit.title,
    custom_title: visit.customTitle,
    description: visit.description,
    nodeNumber: visitIds.includes(visit.id) ? visitIds.indexOf(visit.id) + 1 : null,
    photos: photoRows.map(p => ({ id: p.id, alt: p.caption || p.original_name || '' }))
  }
  const added = await updateJournalContent(
    tx,
    visit.userId,
    visit.date,
    content => hasEventInJournalContent(content, ev) ? null : appendEventLinesToJournalContent(content, formatJournalEventLine(ev)),
    { createIfMissing: true, defaultTitle: `${visit.date} 하루 기록` }
  )
  if (added) await markEventsApplied(tx, visit.userId, [{ id: visit.id, journal_date: visit.date }])
  return added
}

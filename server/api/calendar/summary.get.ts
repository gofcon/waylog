import { resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import { listJournals, resolveJournalOwner } from '../../utils/journalStore'

export default defineEventHandler(async (event) => {
  const [db, scope] = await Promise.all([
    getDb(),
    resolveDataScope(event)
  ])
  const eventScope = eventScopeCondition('timeline_events', scope)

  // 1. 이벤트 집계 (날짜별 이벤트 건수 및 지출 합계 - 활성 조직 및 미숨김 항목)
  let eventSql = `
    SELECT 
      journal_date as date,
      COUNT(id) as event_count,
      SUM(CASE WHEN amount IS NOT NULL THEN amount ELSE 0 END) as total_expense
    FROM timeline_events
    WHERE (is_hidden IS NULL OR is_hidden = 0)
      AND ${eventScope.sql}
  `
  const params: SqlArg[] = [...eventScope.args]
  eventSql += ` GROUP BY journal_date`

  // 이벤트 집계와 일기 요약을 병렬 조회
  const [eventStats, journals] = await Promise.all([
    db.all<{ date: string, event_count: number, total_expense: number }>(eventSql, params),
    // 일기 요약은 본인 일기만
    resolveJournalOwner(db, scope.userId)
      .then(owner => listJournals(db, owner))
      .then(list => list.map(j => ({
        date: j.date,
        title: j.title || '',
        mood: j.mood || 'good',
        weather: j.weather || 'sunny',
        has_content: String(j.content || '').trim().length > 0 ? 1 : 0
      })))
  ])

  const eventMap = new Map<string, { event_count: number, total_expense: number }>()
  for (const e of eventStats) {
    eventMap.set(e.date, { event_count: e.event_count, total_expense: e.total_expense })
  }

  const journalMap = new Map<string, typeof journals[0]>()
  for (const j of journals) {
    journalMap.set(j.date, j)
  }

  // 3. 모든 고유 날짜 통합 (일기만 있는 날 + 타임라인 이벤트만 있는 날 모두 포함)
  const allDates = new Set<string>([...eventMap.keys(), ...journalMap.keys()])
  const summary = Array.from(allDates).map((date) => {
    const ev = eventMap.get(date) || { event_count: 0, total_expense: 0 }
    const j = journalMap.get(date) || { title: '', mood: 'good', weather: 'sunny', has_content: 0 }
    return {
      date,
      title: j.title,
      mood: j.mood,
      weather: j.weather,
      has_content: j.has_content,
      event_count: ev.event_count,
      total_expense: ev.total_expense
    }
  }).sort((a, b) => b.date.localeCompare(a.date))

  return { summary }
})

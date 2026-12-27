import type { DashboardApiResponse } from '#shared/types/domain'
import { getTodayKst } from '#shared/utils/date'
import type { SqlArg } from '../../utils/db'
import { resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import { listJournals, resolveJournalOwner } from '../../utils/journalStore'

const ALLOWED_DAYS = new Set([7, 30, 90])

function shiftDate(dateStr: string, deltaDays: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`)
  return new Date(ms + deltaDays * 86400_000).toISOString().slice(0, 10)
}

function buildDateRange(from: string, to: string): string[] {
  const out: string[] = []
  let cur = from
  while (cur <= to && out.length < 120) {
    out.push(cur)
    cur = shiftDate(cur, 1)
  }
  return out
}

function computeDiaryStreak(dates: Set<string>, today: string): number {
  let streak = 0
  let cur = dates.has(today) ? today : shiftDate(today, -1)
  while (dates.has(cur) && streak < 3650) {
    streak++
    cur = shiftDate(cur, -1)
  }
  return streak
}

/** 라이프로그 대시보드 집계 API (GET /api/dashboard?days=7|30|90) */
export default defineEventHandler(async (event): Promise<DashboardApiResponse> => {
  const [db, scope] = await Promise.all([
    getDb(),
    resolveDataScope(event)
  ])

  const query = getQuery(event)
  const rawDays = Number(query.days || 30)
  const days = ALLOWED_DAYS.has(rawDays) ? rawDays : 30
  const to = getTodayKst()
  const from = shiftDate(to, -(days - 1))

  const eventScope = eventScopeCondition('timeline_events', scope)
  const eventArgs: SqlArg[] = [from, to, ...eventScope.args]

  const fromUtcIso = new Date(`${from}T00:00:00+09:00`).toISOString()
  const toUtcIso = new Date(`${to}T23:59:59.999+09:00`).toISOString()

  // Turso 최적화: 상관 서브쿼리 없이 4개 쿼리를 병렬 실행 후 메모리 집계
  const [events, photoCountRow, allJournals, gpsStatsRow] = await Promise.all([
    db.all<{
      id: string
      journal_date: string
      timestamp: string
      source: string
      category: string
      title: string
      custom_title: string | null
      amount: number | null
      metadata_json: string | null
    }>(
      `SELECT id, journal_date, timestamp, source, category, title, custom_title, amount, metadata_json
       FROM timeline_events
       WHERE (is_hidden IS NULL OR is_hidden = 0)
         AND journal_date >= ? AND journal_date <= ?
         AND ${eventScope.sql}
       ORDER BY timestamp DESC`,
      eventArgs
    ),
    db.get<{ cnt: number }>(
      `SELECT COUNT(id) as cnt FROM event_photos
       WHERE journal_date >= ? AND journal_date <= ?
         AND (user_id = ? OR user_id IS NULL OR is_shared = 1)`,
      [from, to, scope.userId]
    ),
    resolveJournalOwner(db, scope.userId).then(owner => listJournals(db, owner)),
    db.get<{ cnt: number, max_alt: number | null }>(
      `SELECT COUNT(id) as cnt, MAX(altitude) as max_alt
       FROM owntracks_points
       WHERE user_id = ? AND timestamp >= ? AND timestamp <= ?`,
      [scope.userId, fromUtcIso, toUtcIso]
    )
  ])

  const allDiaryDates = new Set(
    allJournals
      .filter(j => String(j.content || '').trim().length > 0 || String(j.title || '').trim().length > 0)
      .map(j => j.date)
  )
  const rangeJournals = allJournals.filter(j => j.date >= from && j.date <= to && allDiaryDates.has(j.date))

  const dailyMap = new Map<string, { visits: number, expense: number }>()
  for (const d of buildDateRange(from, to)) {
    dailyMap.set(d, { visits: 0, expense: 0 })
  }

  let visitCount = 0
  let totalExpense = 0
  let memoCount = 0
  const placeMap = new Map<string, { count: number, lastDate: string }>()
  const expenseCatMap = new Map<string, { amount: number, count: number }>()

  for (const ev of events) {
    const day = dailyMap.get(ev.journal_date)
    const displayTitle = (ev.custom_title || ev.title || '').trim()
    let meta: Record<string, unknown> = {}
    if (ev.metadata_json) {
      try {
        meta = JSON.parse(ev.metadata_json)
      } catch { /* ignore */ }
    }

    const isVisit = ev.category === 'location' && meta.kind !== 'activity'
    if (isVisit) {
      visitCount++
      if (day) day.visits++
      if (displayTitle) {
        const prev = placeMap.get(displayTitle)
        if (!prev) {
          placeMap.set(displayTitle, { count: 1, lastDate: ev.journal_date })
        } else {
          prev.count++
          if (ev.journal_date > prev.lastDate) prev.lastDate = ev.journal_date
        }
      }
    }

    if (ev.amount !== null && Number.isFinite(Number(ev.amount)) && Number(ev.amount) > 0) {
      const amt = Number(ev.amount)
      totalExpense += amt
      if (day) day.expense += amt
      const cat = String(meta.category || ev.category || '기타').trim() || '기타'
      const prevCat = expenseCatMap.get(cat) || { amount: 0, count: 0 }
      prevCat.amount += amt
      prevCat.count++
      expenseCatMap.set(cat, prevCat)
    }

    if (ev.source === 'memo' || ev.category === 'memo' || ev.category === 'message') {
      memoCount++
    }
  }

  const dailySeries = Array.from(dailyMap.entries()).map(([date, stat]) => ({
    date,
    label: date.slice(5).replace('-', '/'),
    visits: stat.visits,
    expense: Math.round(stat.expense),
    hasDiary: allDiaryDates.has(date)
  }))

  const topPlaces = Array.from(placeMap.entries())
    .map(([title, info]) => ({ title, count: info.count, lastDate: info.lastDate }))
    .sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate))
    .slice(0, 8)

  const expenseByCategory = Array.from(expenseCatMap.entries())
    .map(([category, info]) => ({ category, amount: Math.round(info.amount), count: info.count }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6)

  const moodMap = new Map<string, number>()
  for (const j of rangeJournals) {
    const mood = j.mood || 'good'
    moodMap.set(mood, (moodMap.get(mood) || 0) + 1)
  }
  const moodCounts = Array.from(moodMap.entries())
    .map(([mood, count]) => ({ mood, count }))
    .sort((a, b) => b.count - a.count)

  const recentActivities = events.slice(0, 8).map(ev => ({
    id: ev.id,
    date: ev.journal_date,
    timestamp: ev.timestamp,
    source: ev.source,
    category: ev.category,
    title: (ev.custom_title || ev.title || '').trim(),
    amount: ev.amount !== null ? Number(ev.amount) : null
  }))

  return {
    range: { from, to, days },
    kpi: {
      visitCount,
      uniquePlaces: placeMap.size,
      totalExpense: Math.round(totalExpense),
      photoCount: Number(photoCountRow?.cnt || 0),
      diaryCount: rangeJournals.length,
      diaryStreak: computeDiaryStreak(allDiaryDates, to),
      memoCount,
      gpsPointCount: Number(gpsStatsRow?.cnt || 0),
      maxAltitude: gpsStatsRow?.max_alt !== null && gpsStatsRow?.max_alt !== undefined
        ? Math.round(Number(gpsStatsRow.max_alt))
        : null
    },
    dailySeries,
    topPlaces,
    expenseByCategory,
    moodCounts,
    recentActivities
  }
})

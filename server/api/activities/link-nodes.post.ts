import { getDb } from '../../utils/db'
import { resolveDataScope } from '../../utils/dataScope'
import { readBodyWith } from '../../utils/validation'
import { autoLinkNodesForDates, NODE_LINKABLE_SOURCES } from '../../utils/nodeLinks'
import { autoLinkNodesBodySchema } from '#shared/schemas/events'

/**
 * 내 메시지·카드내역·메모 중 아직 장소에 연결되지 않은 기록을 같은 날 방문 노드에 자동 연결
 * - 기능 도입 전 기록을 한 번에 연결할 때 사용 (본인 기록만, 수동 연결은 유지)
 */
export default defineEventHandler(async (event) => {
  const { date, from } = await readBodyWith(event, autoLinkNodesBodySchema)
  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])

  let dates: string[]
  if (date && from && from < date) {
    // 구간: 날짜마다 따로 연결 (최대 31일)
    dates = []
    for (let d = new Date(`${from}T00:00:00Z`); dates.length < 31; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = d.toISOString().slice(0, 10)
      if (key > date) break
      dates.push(key)
    }
  } else if (date) {
    dates = [date]
  } else {
    const rows = await db.all<{ journal_date: string }>(
      `SELECT DISTINCT journal_date FROM timeline_events
       WHERE user_id = ?
         AND source IN (${NODE_LINKABLE_SOURCES.map(() => '?').join(', ')})
         AND node_link_source IS NULL`,
      [scope.userId, ...NODE_LINKABLE_SOURCES]
    )
    dates = rows.map(r => r.journal_date)
  }

  const linked = await autoLinkNodesForDates(db, dates, { userId: scope.userId })
  return { success: true, dates: dates.length, linked }
})

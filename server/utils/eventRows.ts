import type { TimelineEvent } from '#shared/types/domain'
import type { WaylogDb } from './db'

const CHUNK = 500

/** ID 로 기록 조회 (시간순) */
export async function loadEventsByIds(db: Pick<WaylogDb, 'all'>, ids: string[]): Promise<TimelineEvent[]> {
  const events: TimelineEvent[] = []
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK)
    events.push(...await db.all<TimelineEvent>(
      `SELECT * FROM timeline_events WHERE id IN (${chunk.map(() => '?').join(',')})`,
      chunk
    ))
  }
  return events.sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))
}

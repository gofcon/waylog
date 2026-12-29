import { assertCanViewEvents, resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import type { TimelineEvent } from '#shared/types/domain'
import {
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  hasEventInJournalContent,
  nestLinkedEventLines,
  stripLocationAddresses,
  type JournalSyncEvent,
  type JournalSyncPhoto
} from '../../utils/journalSync'
import { loadJournalNodeLinks } from '../../utils/nodeLinks'
import { markEventsApplied, resolveJournalOwner, updateJournalContent } from '../../utils/journalStore'
import { writeJournalFilesInBackground } from '../../utils/journalStorage'
import { applyEventsBodySchema } from '#shared/schemas/events'
import { readBodyWith } from '../../utils/validation'

const SQLITE_CHUNK_SIZE = 500

export default defineEventHandler(async (event) => {
  const { eventIds: uniqueIds } = await readBodyWith(event, applyEventsBodySchema)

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
  // 장소에 연결된 메시지·카드내역은 일기에서도 그 장소 아래 리스트로 모음
  const dates = [...eventsByDate.keys()]
  const eventScope = eventScopeCondition('timeline_events', scope)

  const [nodeLinksEntries, nodeNumberEntries, photoRows] = await Promise.all([
    Promise.all(dates.map(async date => [date, await loadJournalNodeLinks(db, date)] as const)),
    // 날짜별 전체 위치 이벤트 기준 node 순번(1-based) 계산
    Promise.all(dates.map(async (date) => {
      const locRows = await db.all<{ id: string, metadata_json: string | null }>(
        `SELECT id, metadata_json FROM timeline_events
         WHERE journal_date = ? AND category = 'location'
           AND (is_hidden IS NULL OR is_hidden = 0)
           AND ${eventScope.sql}
         ORDER BY timestamp ASC`,
        [date, ...eventScope.args]
      )
      const map = new Map<string, number>()
      let seq = 0
      for (const r of locRows) {
        let isActivity = false
        if (r.metadata_json) {
          try {
            isActivity = JSON.parse(r.metadata_json)?.kind === 'activity'
          } catch { /* ignore */ }
        }
        if (!isActivity) {
          seq++
          map.set(r.id, seq)
        }
      }
      return [date, map] as const
    })),
    // 대상 이벤트에 연결된 사진 조회 (일기 마크다운 이미지 첨부용)
    (async () => {
      const out: { id: string, event_id: string, caption: string | null, original_name: string | null }[] = []
      for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
        const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
        const placeholders = chunk.map(() => '?').join(',')
        const rows = await db.all<{ id: string, event_id: string, caption: string | null, original_name: string | null }>(
          `SELECT id, event_id, caption, original_name FROM event_photos
           WHERE event_id IN (${placeholders})
             AND (user_id = ? OR user_id IS NULL OR is_shared = 1)
           ORDER BY taken_at ASC, created_at ASC`,
          [...chunk, scope.userId]
        )
        out.push(...rows)
      }
      return out
    })()
  ])

  const nodeLinksByDate = new Map(nodeLinksEntries)
  const nodeNumbersByDate = new Map(nodeNumberEntries)
  const photosByEvent = new Map<string, JournalSyncPhoto[]>()
  for (const p of photoRows) {
    const list = photosByEvent.get(p.event_id) || []
    list.push({ id: p.id, alt: p.caption || p.original_name || '' })
    photosByEvent.set(p.event_id, list)
  }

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
      const nodeNumbers = nodeNumbersByDate.get(date) || new Map<string, number>()
      const dayEventMap = new Map<string, JournalSyncEvent>(evList.map(e => [e.id, e]))
      // 연결된 부모 장소가 이번 요청에 없어도 매칭할 수 있도록 해당 날짜 위치 이벤트도 맵에 포함
      const dayLocations = await tx.all<JournalSyncEvent>(
        `SELECT id, timestamp, source, category, title, custom_title, description, amount
         FROM timeline_events
         WHERE journal_date = ? AND category = 'location' AND (is_hidden IS NULL OR is_hidden = 0)`,
        [date]
      )
      for (const loc of dayLocations) {
        if (!dayEventMap.has(loc.id)) dayEventMap.set(loc.id, loc)
      }

      await updateJournalContent(
        tx,
        owner,
        date,
        (content) => {
          let nextContent = content || ''
          for (const ev of evList) {
            if (!hasEventInJournalContent(nextContent, ev)) {
              const block = formatJournalEventLine({
                ...ev,
                nodeNumber: nodeNumbers.get(ev.id) ?? null,
                photos: photosByEvent.get(ev.id) || []
              })
              nextContent = appendEventLinesToJournalContent(nextContent, block)
            }
          }
          const nested = nestLinkedEventLines(stripLocationAddresses(nextContent), nodeLinksByDate.get(date) || new Map(), dayEventMap)
          return nested !== (content || '').trim() ? nested : null
        },
        { createIfMissing: true, defaultTitle: `${date} 하루 기록` }
      )
      appliedCount += evList.length
      updatedDates.push(date)
    }
  })
  await writeJournalFilesInBackground(db, scope.userId, updatedDates)

  return {
    success: true,
    appliedCount,
    updatedDates,
    message: `${appliedCount}개의 활동 항목이 해당 일기(${updatedDates.join(', ')})에 반영되었습니다.`
  }
})

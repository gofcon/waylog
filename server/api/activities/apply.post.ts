import { assertCanViewEvents, resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import { loadEventsByIds } from '../../utils/eventRows'
import type { TimelineEvent } from '#shared/types/domain'
import {
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  hasEventInJournalContent,
  insertLinkedEventLines,
  nestLinkedEventLines,
  stripLocationAddresses,
  withEditedHeadings,
  type JournalSyncEvent,
  type JournalSyncPhoto
} from '../../utils/journalSync'
import { linkedItemIds, loadJournalDayNodes, type JournalDayNodes } from '../../utils/nodeLinks'
import { loadAppliedPlaces, markEventsApplied, updateJournalContent } from '../../utils/journalStore'
import { writeJournalFilesInBackground } from '../../utils/journalStorage'
import { applyEventsBodySchema } from '#shared/schemas/events'
import { readBodyWith } from '../../utils/validation'

const SQLITE_CHUNK_SIZE = 500

/** 내 일기에 반영. 장소를 반영하면 활동 화면에서 그 장소에 묶여 보이는 메시지와 사진도 함께 넣음 */
export default defineEventHandler(async (event) => {
  const { eventIds } = await readBodyWith(event, applyEventsBodySchema)

  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])
  const requested = await loadEventsByIds(db, eventIds)

  // 일기 반영은 본인 일기에 대한 작업이므로 조회 가능한 기록이면 허용 (조직 공유 방문 기록 포함)
  await assertCanViewEvents(db, scope, requested.map(e => e.id))

  if (requested.length === 0) {
    return { success: true, appliedCount: 0, message: '적용할 이벤트를 찾지 못했습니다.' }
  }

  const dates = [...new Set(requested.map(ev => ev.journal_date))]
  const eventScope = eventScopeCondition('timeline_events', scope)
  const days = new Map<string, JournalDayNodes>(await Promise.all(dates.map(async date =>
    [date, await loadJournalDayNodes(db, scope.userId, date, eventScope, requested.map(ev => ev.id))] as const
  )))

  // 합쳐진 방문은 화면에 남은 방문으로 바꾸고, 그 장소에 연결된 기록을 더함
  const targetIds = new Set(requested.map(ev => days.get(ev.journal_date)!.alias.get(ev.id) || ev.id))
  for (const day of days.values()) for (const id of linkedItemIds(day, targetIds)) targetIds.add(id)
  const uniqueIds = [...targetIds]
  const events: TimelineEvent[] = await loadEventsByIds(db, uniqueIds)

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

  // 대상과, 거기 합쳐진 방문에 연결된 사진 조회 (일기 마크다운 이미지 첨부용)
  const photoOwner = new Map<string, string>()
  for (const ev of events) {
    for (const id of days.get(ev.journal_date)?.members.get(ev.id) || [ev.id]) photoOwner.set(id, ev.id)
  }
  const photosByEvent = new Map<string, JournalSyncPhoto[]>()
  const photoEventIds = [...photoOwner.keys()]
  for (let i = 0; i < photoEventIds.length; i += SQLITE_CHUNK_SIZE) {
    const chunk = photoEventIds.slice(i, i + SQLITE_CHUNK_SIZE)
    const rows = await db.all<{ id: string, event_id: string, caption: string | null, original_name: string | null }>(
      `SELECT id, event_id, caption, original_name FROM event_photos
       WHERE event_id IN (${chunk.map(() => '?').join(',')})
         AND (user_id = ? OR user_id IS NULL OR is_shared = 1)
       ORDER BY taken_at ASC, created_at ASC`,
      [...chunk, scope.userId]
    )
    for (const p of rows) {
      const ownerId = photoOwner.get(p.event_id)!
      const list = photosByEvent.get(ownerId) || []
      list.push({ id: p.id, alt: p.caption || p.original_name || '' })
      photosByEvent.set(ownerId, list)
    }
  }

  // 전에 반영한 장소: 일기에서 이름을 고쳐 썼으면 그 제목으로 알아보고 또 넣지 않음
  const appliedPlaces = new Map(await Promise.all(dates.map(async date => [date, await loadAppliedPlaces(db, scope.userId, date)] as const)))

  await db.transaction(async (tx) => {
    // 1. 본인 기록의 숨김만 복원 (다른 구성원 기록은 수정하지 않음) + 본인 기준 반영 상태 기록
    for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE)
      const placeholders = chunk.map(() => '?').join(',')
      await tx.run(
        `UPDATE timeline_events SET is_hidden = 0
         WHERE id IN (${placeholders}) AND user_id = ?`,
        [...chunk, scope.userId]
      )
    }
    await markEventsApplied(tx, scope.userId, events)

    // 2. 본인 일기 본문에 내용 반영
    for (const [date, dayEvents] of eventsByDate.entries()) {
      const day = days.get(date)!
      const applied = appliedPlaces.get(date) || []
      const dayEventMap = new Map<string, JournalSyncEvent>(dayEvents.map(e => [e.id, e]))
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
        scope.userId,
        date,
        (content) => {
          let nextContent = content || ''
          const evList = withEditedHeadings(nextContent, dayEvents, applied)
          for (const place of withEditedHeadings(nextContent, [...dayEventMap.values()], applied)) dayEventMap.set(place.id, place)
          const placeIds = new Set(evList.filter(ev => ev.category === 'location').map(ev => ev.id))
          for (const ev of evList) {
            // 반영하는 장소에 연결된 기록은 아래에서 그 장소 밑에 넣음
            if (placeIds.has(day.itemToNode.get(ev.id) || '')) continue
            if (!hasEventInJournalContent(nextContent, ev)) {
              const block = formatJournalEventLine({
                ...ev,
                nodeNumber: day.numbers.get(ev.id) ?? null,
                photos: photosByEvent.get(ev.id) || []
              })
              nextContent = appendEventLinesToJournalContent(nextContent, block)
            }
          }
          // 예전에 따로 반영해 둔 줄을 먼저 장소 아래로 모은 뒤, 빠진 것을 넣음
          let nested = nestLinkedEventLines(stripLocationAddresses(nextContent), day.itemToNode, dayEventMap)
          for (const place of evList.filter(ev => placeIds.has(ev.id))) {
            nested = insertLinkedEventLines(nested, place, evList.filter(ev => day.itemToNode.get(ev.id) === place.id))
          }
          return nested !== (content || '').trim() ? nested : null
        },
        { createIfMissing: true, defaultTitle: `${date} 하루 기록` }
      )
      appliedCount += dayEvents.length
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

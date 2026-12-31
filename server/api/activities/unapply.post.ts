import { assertCanViewEvents, resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import { loadEventsByIds } from '../../utils/eventRows'
import { linkedItemIds, loadJournalDayNodes } from '../../utils/nodeLinks'
import type { TimelineEvent } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { removeEventsFromJournalContent, withEditedHeadings } from '../../utils/journalSync'
import { loadAppliedPlaces, unmarkEventsApplied, updateJournalContent } from '../../utils/journalStore'
import { isShownByDefault } from '../../utils/journalVisibility'
import { writeJournalFilesInBackground } from '../../utils/journalStorage'
import { applyEventsBodySchema } from '#shared/schemas/events'
import { readBodyWith } from '../../utils/validation'

const SQLITE_CHUNK_SIZE = 500

/** 내 일기에서 빼기. 장소를 빼면 거기 합쳐진 방문과 연결된 메시지의 줄도 함께 뺌 */
export default defineEventHandler(async (event) => {
  const { eventIds } = await readBodyWith(event, applyEventsBodySchema)

  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])
  const requested = await loadEventsByIds(db, eventIds)

  // 일기 반영은 본인 일기에 대한 작업이므로 조회 가능한 기록이면 허용 (조직 공유 방문 기록 포함)
  await assertCanViewEvents(db, scope, requested.map(e => e.id))

  if (requested.length === 0) {
    return { success: true, unappliedCount: 0, message: '대상 이벤트를 찾지 못했습니다.' }
  }

  const targetIds = new Set(requested.map(ev => ev.id))
  const eventScope = eventScopeCondition('timeline_events', scope)
  for (const date of new Set(requested.map(ev => ev.journal_date))) {
    const day = await loadJournalDayNodes(db, scope.userId, date, eventScope)
    const nodeIds = new Set(requested.filter(ev => ev.journal_date === date).map(ev => day.alias.get(ev.id)).filter((id): id is string => Boolean(id)))
    for (const nodeId of nodeIds) for (const id of day.members.get(nodeId) || []) targetIds.add(id)
    for (const id of linkedItemIds(day, nodeIds)) targetIds.add(id)
  }
  const uniqueIds = [...targetIds]
  const events = await loadEventsByIds(db, uniqueIds)

  // 날짜별 그룹핑
  const eventsByDate = new Map<string, TimelineEvent[]>()
  for (const ev of events) {
    if (!eventsByDate.has(ev.journal_date)) {
      eventsByDate.set(ev.journal_date, [])
    }
    eventsByDate.get(ev.journal_date)!.push(ev)
  }

  let unappliedCount = 0
  const updatedDates: string[] = []

  const appliedPlaces = new Map(await Promise.all([...eventsByDate.keys()].map(async date =>
    [date, await loadAppliedPlaces(db, scope.userId, date)] as const
  )))

  await db.transaction(async (tx) => {
    // 1. 본인 기준 반영 상태 해제 (일기는 사람마다 따로 → 다른 구성원 일기에는 영향 없음)
    // - 방문 · 메시지 · 웹 기록은 반영 상태만으로 일기 노출이 결정되므로 숨기지 않음
    // - 직접 적은 기록 · 지출처럼 기본으로 나오는 항목은 본인 것만 숨겨야 내 일기에서 빠짐
    // - 장소를 따라 함께 빠지는 지출은 숨기지 않음 (숨기면 활동의 장소에서도 사라짐)
    const hideIds = requested
      .filter(ev => isShownByDefault(ev))
      .filter(ev => ev.user_id === scope.userId)
      .map(ev => ev.id)
    for (let i = 0; i < hideIds.length; i += SQLITE_CHUNK_SIZE) {
      const chunk = hideIds.slice(i, i + SQLITE_CHUNK_SIZE)
      await tx.run(
        `UPDATE timeline_events SET is_hidden = 1 WHERE id IN (${chunk.map(() => '?').join(',')})`,
        chunk
      )
    }
    await unmarkEventsApplied(tx, scope.userId, uniqueIds)

    // 2. 본인 일기 본문에서 자동 반영된 라인만 안전하게 제거 (사용자 작성 문장 보호)
    for (const [date, evList] of eventsByDate.entries()) {
      const changed = await updateJournalContent(tx, scope.userId, date, content =>
        content ? removeEventsFromJournalContent(content, withEditedHeadings(content, evList, appliedPlaces.get(date) || [])) : null
      )
      if (changed) updatedDates.push(date)
      unappliedCount += evList.length
    }
  })
  await writeJournalFilesInBackground(db, scope.userId, updatedDates)

  return {
    success: true,
    unappliedCount,
    updatedDates,
    message: `${unappliedCount}개의 활동 항목이 일기 및 타임라인에서 제외(반영 취소)되었습니다.`
  }
})

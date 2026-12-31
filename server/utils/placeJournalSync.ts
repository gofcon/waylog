import type { WaylogDb } from './db'
import { eventScopeCondition, type DataScope } from './dataScopeRules'
import { loadEventsByIds } from './eventRows'
import { writeJournalFilesInBackground } from './journalStorage'
import { loadAppliedPlaces, markEventsApplied, unmarkEventsApplied, updateJournalContent } from './journalStore'
import { moveLinkedEventLine, movePlacePhotoLine, withEditedHeadings } from './journalSync'
import { loadJournalDayNodes } from './nodeLinks'

/**
 * 메시지 · 사진을 장소에 붙이거나 뗀 뒤(저장이 끝난 뒤) 내 일기 본문을 맞춤
 * - 이미 일기에 반영한 장소만. 반영하지 않은 장소는 반영할 때 함께 들어감
 * - 연결은 이미 저장됐으므로 실패해도 오류를 던지지 않음
 */
export async function syncPlaceJournal(
  db: WaylogDb,
  scope: DataScope,
  dates: string[],
  changed: { messageIds?: string[], photoIds?: string[] }
): Promise<void> {
  const { messageIds = [], photoIds = [] } = changed
  if (messageIds.length + photoIds.length === 0) return
  const updated: string[] = []
  try {
    for (const date of new Set(dates)) {
      if (await syncDay(db, scope, date, messageIds, photoIds)) updated.push(date)
    }
  } catch (err: unknown) {
    console.warn('[place journal] 일기 본문 맞추기 실패:', getErrorMessage(err))
  }
  await writeJournalFilesInBackground(db, scope.userId, updated)
}

async function syncDay(db: WaylogDb, scope: DataScope, date: string, messageIds: string[], photoIds: string[]): Promise<boolean> {
  const applied = await loadAppliedPlaces(db, scope.userId, date)
  if (applied.length === 0) return false

  const [day, messages, photos] = await Promise.all([
    loadJournalDayNodes(db, scope.userId, date, eventScopeCondition('timeline_events', scope)),
    loadEventsByIds(db, messageIds),
    photoIds.length === 0
      ? []
      : db.all<{ id: string, event_id: string | null, caption: string | null, original_name: string | null }>(
          `SELECT id, event_id, caption, original_name FROM event_photos WHERE id IN (${photoIds.map(() => '?').join(', ')})`,
          photoIds
        )
  ])
  const photoById = new Map(photos.map(photo => [photo.id, photo]))
  /** 화면에서 합쳐진 방문까지 보아, 붙은 곳에 해당하는 반영한 장소 */
  const appliedIdOf = (nodeId?: string | null) => {
    const node = nodeId ? day.alias.get(nodeId) : undefined
    return node ? applied.find(place => day.alias.get(place.id) === node)?.id : undefined
  }
  const messagePlace = new Map(messages.map(ev => [ev.id, appliedIdOf(day.itemToNode.get(ev.id))]))

  return db.transaction(async (tx) => {
    // 일기 왼쪽 목록에도 장소를 따라 보이고 빠지게
    await markEventsApplied(tx, scope.userId, messages.filter(ev => messagePlace.get(ev.id)))
    await unmarkEventsApplied(tx, scope.userId, messages.filter(ev => !messagePlace.get(ev.id)).map(ev => ev.id))

    return updateJournalContent(tx, scope.userId, date, (content) => {
      const places = withEditedHeadings(content, applied, applied)
      const placeOf = (id?: string) => places.find(place => place.id === id) ?? null
      let next = content
      for (const ev of messages) next = moveLinkedEventLine(next, ev, placeOf(messagePlace.get(ev.id)))
      for (const id of photoIds) {
        const photo = photoById.get(id)
        next = movePlacePhotoLine(next, { id, alt: photo?.caption || photo?.original_name }, places, placeOf(appliedIdOf(photo?.event_id)))
      }
      return next
    })
  })
}

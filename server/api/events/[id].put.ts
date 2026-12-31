import type { TimelineEvent } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { requireModifiableEvent, resolveDataScope } from '../../utils/dataScope'
import { ORG_SHARED_EVENT_SOURCES, PRIVATE_EVENT_SOURCES } from '../../utils/dataScopeRules'
import { updateJournalContent } from '../../utils/journalStore'
import { writeJournalFilesInBackground } from '../../utils/journalStorage'
import { normalizeKstTimestamp } from '#shared/utils/date'
import { isVisitSource } from '#shared/utils/eventSources'
import { updateEventSchema } from '#shared/schemas/events'
import { readBodyWith } from '../../utils/validation'
import { apiError } from '../../utils/apiError'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '이벤트 ID가 필요합니다.' })
  }

  const body = await readBodyWith(event, updateEventSchema)
  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])
  const existing = await requireModifiableEvent<TimelineEvent>(db, scope, id)

  // 방문 · 이동은 앱(휴대폰)이 정한 기록: 웹에서는 바꾸지 않음
  if (isVisitSource(existing.source) && existing.category === 'location') {
    throw apiError(400, 'VISIT_READONLY', '방문 장소는 앱의 기록이라 웹에서 바꿀 수 없습니다.')
  }

  const customTitle = body.custom_title !== undefined
    ? (body.custom_title?.trim() || null)
    : (existing.custom_title || null)
  const title = body.title ?? existing.title
  const description = body.description !== undefined ? body.description.trim() : existing.description
  const category = body.category || existing.category
  const timestamp = normalizeKstTimestamp(body.timestamp) || existing.timestamp
  const amount = Math.round((body.amount !== undefined ? body.amount : existing.amount) ?? 0)

  // 조직 공유 여부: 메모·지출 등만 변경 가능 (방문 기록은 항상 공유, 웹기록은 공유 불가)
  let isShared = existing.is_shared ?? null
  if (typeof body.is_shared === 'boolean') {
    const source = String(existing.source || '')
    if ((PRIVATE_EVENT_SOURCES as readonly string[]).includes(source)) {
      throw apiError(400, 'WEB_HISTORY_NOT_SHAREABLE', '웹기록은 공유할 수 없습니다.')
    }
    if (!(ORG_SHARED_EVENT_SOURCES as readonly string[]).includes(source)) {
      isShared = body.is_shared ? 1 : 0
    }
  }

  if (!title && !customTitle) {
    throw createError({ statusCode: 400, statusMessage: '제목 또는 표시명을 입력해야 합니다.' })
  }

  const oldDisplayName = existing.custom_title || existing.title
  const newDisplayName = customTitle || title

  // 1. timeline_events 수정
  await db.run(
    `
    UPDATE timeline_events
    SET custom_title = ?, title = ?, description = ?, category = ?, timestamp = ?, amount = ?, is_shared = ?
    WHERE id = ?
  `,
    [customTitle, title, description, category, timestamp, amount, isShared, id]
  )

  // 2. 해당 날짜의 일기 본문에 기존 표시명이 있었다면 새 표시명으로 업데이트 (동기화)
  if (oldDisplayName !== newDisplayName) {
    try {
      // 본인 일기만 동기화 (다른 구성원 일기는 수정하지 않음)
      const changed = await updateJournalContent(db, scope.userId, existing.journal_date, content =>
        content.includes(oldDisplayName) ? content.split(oldDisplayName).join(newDisplayName) : null
      )
      if (changed) await writeJournalFilesInBackground(db, scope.userId, [existing.journal_date])
    } catch (jErr: unknown) {
      console.warn('[events.put] 일기 본문 제목 동기화 오류:', getErrorMessage(jErr))
    }
  }

  return {
    success: true,
    event: {
      id,
      custom_title: customTitle,
      title,
      display_title: newDisplayName,
      description,
      is_shared: isShared,
      category,
      timestamp,
      amount
    },
    message: '이벤트가 성공적으로 수정되었습니다.'
  }
})

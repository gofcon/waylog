import type { TimelineEvent } from '#shared/types/domain'
import { getDb } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '이벤트 ID가 필요합니다.' })
  }

  const body = await readBody(event)
  const db = await getDb()

  const existing = await db.get<TimelineEvent>('SELECT * FROM timeline_events WHERE id = ?', [id])
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: '해당 이벤트를 찾을 수 없습니다.' })
  }

  const customTitle = body.custom_title !== undefined
    ? (body.custom_title && String(body.custom_title).trim() ? String(body.custom_title).trim() : null)
    : (existing.custom_title || null)
  const title = body.title !== undefined ? String(body.title).trim() : existing.title
  const description = body.description !== undefined ? String(body.description).trim() : existing.description
  const category = body.category || existing.category
  const timestamp = body.timestamp || existing.timestamp
  const amount = body.amount !== undefined && body.amount !== null && body.amount !== ''
    ? Number(body.amount)
    : (body.amount === null ? null : existing.amount)

  if (!title && !customTitle) {
    throw createError({ statusCode: 400, statusMessage: '제목 또는 표시명을 입력해야 합니다.' })
  }

  const oldDisplayName = existing.custom_title || existing.title
  const newDisplayName = customTitle || title

  // 1. timeline_events 수정
  await db.run(
    `
    UPDATE timeline_events
    SET custom_title = ?, title = ?, description = ?, category = ?, timestamp = ?, amount = ?
    WHERE id = ?
  `,
    [customTitle, title, description, category, timestamp, amount, id]
  )

  // 2. 해당 날짜의 일기 본문에 기존 표시명이 있었다면 새 표시명으로 업데이트 (동기화)
  if (oldDisplayName !== newDisplayName) {
    try {
      const journal = await db.get<{ content?: string }>('SELECT content FROM journals WHERE date = ?', [existing.journal_date])
      if (journal && journal.content && journal.content.includes(oldDisplayName)) {
        const newContent = journal.content.split(oldDisplayName).join(newDisplayName)
        await db.run('UPDATE journals SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE date = ?', [
          newContent,
          existing.journal_date
        ])
      }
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
      category,
      timestamp,
      amount
    },
    message: '이벤트가 성공적으로 수정되었습니다.'
  }
})

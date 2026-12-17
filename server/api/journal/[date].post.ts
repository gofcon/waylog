import { requireAuthSession } from '../../utils/security'
import { resolveJournalOwner, saveJournal } from '../../utils/journalStore'

export default defineEventHandler(async (event) => {
  const date = getRouterParam(event, 'date')
  if (!date) {
    throw createError({ statusCode: 400, statusMessage: 'Date is required' })
  }

  const body = (await readBody(event)) || {}
  const session = await requireAuthSession(event)
  const db = await getDb()

  // 일기는 본인 전용 — 요청 사용자의 (user_id, date) 일기에만 저장
  const owner = await resolveJournalOwner(db, session.user.id)
  await saveJournal(db, owner, date, {
    title: body.title ?? '',
    content: body.content ?? '',
    weather: body.weather ?? 'sunny',
    mood: body.mood ?? 'good',
    tags: body.tags ?? ''
  })

  return { success: true, date }
})

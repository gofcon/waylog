import { writeJournalFiles } from '../../utils/journalStorage'
import { resolveJournalOwner, saveJournal } from '../../utils/journalStore'
import { saveJournalSchema } from '#shared/schemas/journal'
import { readBodyWith } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const date = getRouterParam(event, 'date')
  if (!date) {
    throw createError({ statusCode: 400, statusMessage: 'Date is required' })
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: '날짜는 YYYY-MM-DD 형식이어야 합니다.' })
  }

  const body = await readBodyWith(event, saveJournalSchema)
  const session = await requireAuthSession(event)
  const db = await getDb()

  // 일기는 본인 전용 — 요청 사용자의 (user_id, date) 일기에만 저장
  const owner = await resolveJournalOwner(db, session.user.id)
  await saveJournal(db, owner, date, body)
  // 저장소가 있으면 md 파일로도 남김 (실패해도 일기 저장은 성공)
  const { result: file } = await writeJournalFiles(db, session.user.id, [date])

  return { success: true, date, file }
})

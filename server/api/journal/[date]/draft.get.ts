import { getDb } from '../../../utils/db'
import { readJournalDraft } from '../../../utils/journalStorage'

/** 저장소에 있는 그 날짜의 일기 초안 (이미 쓴 일기가 있어도 불러올 수 있게 따로 둠) */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  setHeader(event, 'Cache-Control', 'no-store')
  const date = getRouterParam(event, 'date') || ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: '날짜는 YYYY-MM-DD 형식이어야 합니다.' })
  }
  return { draft: await readJournalDraft(await getDb(), session.user.id, date) }
})

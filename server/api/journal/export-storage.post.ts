import { getDb } from '../../utils/db'
import { writeJournalFiles } from '../../utils/journalStorage'
import { listJournals, resolveJournalOwner } from '../../utils/journalStore'
import { assertWritableStorage, requireUserStorage } from '../../utils/userStorage'

/** 지금까지 쓴 본인 일기를 모두 저장소의 md 파일로 올림 (같은 날짜 파일은 덮어씀) */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  assertWritableStorage(await requireUserStorage(db, session.user.id))

  const journals = await listJournals(db, await resolveJournalOwner(db, session.user.id))
  const dates = journals.filter(j => j.content?.trim() || j.title?.trim()).map(j => j.date)
  const { savedCount, failedCount } = await writeJournalFiles(db, session.user.id, dates)
  return { savedCount, failedCount }
})

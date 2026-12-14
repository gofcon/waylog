import type { TimelineEvent } from '#shared/types/domain'
import { removeEventsFromJournalContent } from '../../utils/journalSync'
import { deletePhotosForEventIds } from '../../utils/photoStorage'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Event ID required' })
  }

  const db = await getDb()

  // 1. 이벤트 정보 가져오기
  const ev = await db.get<TimelineEvent>('SELECT * FROM timeline_events WHERE id = ?', [id])
  if (!ev) {
    return { success: true }
  }

  const query = getQuery(event)
  const isPermanent = query.permanent === 'true' || ev.source === 'manual'

  if (isPermanent) {
    await deletePhotosForEventIds(db, [id])
  }

  await db.transaction(async (tx) => {
    // 2. 완전 삭제(permanent) 또는 수동 입력은 DB에서 실제 삭제, 기본 타임라인 제외는 is_hidden = 1 처리
    if (isPermanent) {
      await tx.run('DELETE FROM timeline_events WHERE id = ?', [id])
    } else {
      await tx.run('UPDATE timeline_events SET is_hidden = 1, is_applied = 0 WHERE id = ?', [id])
    }

    // 3. 해당 날짜 일기 본문에서 자동 반영된 라인만 안전하게 제거 (사용자 작성 문장 보호)
    const journal = await tx.get<{ content?: string }>('SELECT content FROM journals WHERE date = ?', [ev.journal_date])
    if (journal?.content) {
      const newContent = removeEventsFromJournalContent(journal.content, [ev])
      if (newContent !== journal.content) {
        await tx.run('UPDATE journals SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE date = ?', [
          newContent,
          ev.journal_date
        ])
      }
    }
  })

  return {
    success: true,
    message: isPermanent ? '이벤트가 데이터베이스에서 완전히 삭제되었습니다.' : '타임라인에서 제외되었습니다. (Activity에서 다시 반영 가능)'
  }
})

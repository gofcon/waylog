import { removeEventsFromJournalContent } from '../../utils/journalSync';
import { deletePhotosForEventIds } from '../../utils/photoStorage';

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Event ID required' });
  }

  const db = getDb();

  // 1. 이벤트 정보 가져오기
  const ev = db.prepare('SELECT * FROM timeline_events WHERE id = ?').get(id) as any;
  if (!ev) {
    return { success: true };
  }

  const query = getQuery(event);
  const isPermanent = query.permanent === 'true' || ev.source === 'manual';

  const runTx = db.transaction(() => {
    // 2. 완전 삭제(permanent) 또는 수동 입력은 DB에서 실제 삭제, 기본 타임라인 제외는 is_hidden = 1 처리
    if (isPermanent) {
      deletePhotosForEventIds(db, [id]);
      db.prepare('DELETE FROM timeline_events WHERE id = ?').run(id);
    } else {
      db.prepare('UPDATE timeline_events SET is_hidden = 1, is_applied = 0 WHERE id = ?').run(id);
    }

    // 3. 해당 날짜 일기 본문에서 자동 반영된 라인만 안전하게 제거 (사용자 작성 문장 보호)
    const journal = db.prepare('SELECT content FROM journals WHERE date = ?').get(ev.journal_date) as { content?: string } | undefined;
    if (journal?.content) {
      const newContent = removeEventsFromJournalContent(journal.content, [ev]);
      if (newContent !== journal.content) {
        db.prepare('UPDATE journals SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE date = ?').run(newContent, ev.journal_date);
      }
    }
  });

  runTx();

  return {
    success: true,
    message: isPermanent ? '이벤트가 데이터베이스에서 완전히 삭제되었습니다.' : '타임라인에서 제외되었습니다. (Activity에서 다시 반영 가능)'
  };
});

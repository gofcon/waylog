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

  // 2. 완전 삭제(permanent) 또는 수동 입력은 DB에서 실제 삭제, 기본 타임라인 제외는 is_hidden = 1 처리
  if (isPermanent) {
    db.prepare('DELETE FROM timeline_events WHERE id = ?').run(id);
  } else {
    db.prepare('UPDATE timeline_events SET is_hidden = 1, is_applied = 0 WHERE id = ?').run(id);
  }

  // 3. 해당 날짜 일기 본문에서도 해당 항목 제거 (동기화)
  const journal = db.prepare('SELECT content FROM journals WHERE date = ?').get(ev.journal_date) as any;
  if (journal && journal.content) {
    const lines = journal.content.split('\n');
    const filteredLines = lines.filter((line: string) => {
      if (ev.custom_title && line.includes(ev.custom_title)) return false;
      if (ev.title && line.includes(ev.title)) return false;
      if (ev.description && ev.description.length > 5 && line.includes(ev.description)) return false;
      return true;
    });
    let newContent = filteredLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (newContent.endsWith('### 📌 활동 기록에서 반영된 항목')) {
      newContent = newContent.replace('### 📌 활동 기록에서 반영된 항목', '').trim();
    }
    db.prepare('UPDATE journals SET content = ? WHERE date = ?').run(newContent, ev.journal_date);
  }

  return {
    success: true,
    message: isPermanent ? '이벤트가 데이터베이스에서 완전히 삭제되었습니다.' : '타임라인에서 제외되었습니다. (Activity에서 다시 반영 가능)'
  };
});

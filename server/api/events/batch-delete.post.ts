import { getDb } from '../../utils/db';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const { ids } = body || {};

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '삭제할 이벤트 ID 배열(ids)이 필요합니다.' });
  }

  const db = getDb();
  const placeholders = ids.map(() => '?').join(',');

  // 대상 이벤트들 조회
  const events = db.prepare(`
    SELECT id, journal_date, title, custom_title, description 
    FROM timeline_events 
    WHERE id IN (${placeholders})
  `).all(...ids) as any[];

  if (events.length === 0) {
    return { success: true, deletedCount: 0, message: '삭제할 이벤트를 찾지 못했습니다.' };
  }

  // 날짜별 그룹핑
  const eventsByDate = new Map<string, any[]>();
  for (const ev of events) {
    if (!eventsByDate.has(ev.journal_date)) {
      eventsByDate.set(ev.journal_date, []);
    }
    eventsByDate.get(ev.journal_date)!.push(ev);
  }

  let deletedCount = 0;

  const runTx = db.transaction(() => {
    // 1. timeline_events 에서 완전 삭제
    const result = db.prepare(`DELETE FROM timeline_events WHERE id IN (${placeholders})`).run(...ids);
    deletedCount = result.changes;

    // 2. 해당 날짜 일기 본문에서도 삭제된 항목 내용 제거 (동기화)
    const getJournal = db.prepare('SELECT content FROM journals WHERE date = ?');
    const updateJournal = db.prepare('UPDATE journals SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE date = ?');

    for (const [date, evList] of eventsByDate.entries()) {
      const journal = getJournal.get(date) as any;
      if (journal && journal.content) {
        let lines = journal.content.split('\n');

        for (const ev of evList) {
          lines = lines.filter((line: string) => {
            if (ev.custom_title && line.includes(ev.custom_title)) return false;
            if (ev.title && line.includes(ev.title)) return false;
            if (ev.description && ev.description.length > 5 && line.includes(ev.description)) return false;
            return true;
          });
        }

        let newContent = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
        if (newContent.endsWith('### 📌 활동 기록에서 반영된 항목')) {
          newContent = newContent.replace('### 📌 활동 기록에서 반영된 항목', '').trim();
        }

        updateJournal.run(newContent, date);
      }
    }
  });

  runTx();

  return {
    success: true,
    deletedCount,
    message: `${deletedCount}개 활동 항목이 삭제되었습니다.`
  };
});

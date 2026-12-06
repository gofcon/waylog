import { getDb } from '../../utils/db';
import { removeEventsFromJournalContent } from '../../utils/journalSync';

const SQLITE_CHUNK_SIZE = 500;

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const eventIds = body.eventIds as string[];

  if (!eventIds || !Array.isArray(eventIds) || eventIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '취소할 eventIds 배열이 필요합니다.' });
  }

  const uniqueIds = Array.from(new Set(eventIds.filter((id): id is string => typeof id === 'string' && id.length > 0)));
  if (uniqueIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '유효한 eventIds가 필요합니다.' });
  }

  const db = getDb();

  // 대상 이벤트들 조회 (500건 단위 청크 처리)
  const events: any[] = [];
  for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT * FROM timeline_events
      WHERE id IN (${placeholders})
    `).all(...chunk) as any[];
    events.push(...rows);
  }

  if (events.length === 0) {
    return { success: true, unappliedCount: 0, message: '대상 이벤트를 찾지 못했습니다.' };
  }

  // 날짜별 그룹핑
  const eventsByDate = new Map<string, any[]>();
  for (const ev of events) {
    if (!eventsByDate.has(ev.journal_date)) {
      eventsByDate.set(ev.journal_date, []);
    }
    eventsByDate.get(ev.journal_date)!.push(ev);
  }

  let unappliedCount = 0;
  const updatedDates: string[] = [];

  const runTx = db.transaction(() => {
    // 1. 타임라인 이벤트 숨김 처리 (is_hidden = 1) 및 반영 상태 해제 (is_applied = 0)
    for (let i = 0; i < uniqueIds.length; i += SQLITE_CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + SQLITE_CHUNK_SIZE);
      const placeholders = chunk.map(() => '?').join(',');
      db.prepare(`UPDATE timeline_events SET is_hidden = 1, is_applied = 0 WHERE id IN (${placeholders})`).run(...chunk);
    }

    // 2. 각 날짜의 일기 본문에서 자동 반영된 라인만 안전하게 제거 (사용자 작성 문장 보호)
    const getJournal = db.prepare('SELECT * FROM journals WHERE date = ?');
    const updateJournal = db.prepare(`
      UPDATE journals
      SET content = ?, updated_at = CURRENT_TIMESTAMP
      WHERE date = ?
    `);

    for (const [date, evList] of eventsByDate.entries()) {
      const journal = getJournal.get(date) as { content?: string } | undefined;
      if (journal?.content) {
        const newContent = removeEventsFromJournalContent(journal.content, evList);
        if (newContent !== journal.content) {
          updateJournal.run(newContent, date);
        }
        updatedDates.push(date);
      }
      unappliedCount += evList.length;
    }
  });

  runTx();

  return {
    success: true,
    unappliedCount,
    updatedDates,
    message: `${unappliedCount}개의 활동 항목이 일기 및 타임라인에서 제외(반영 취소)되었습니다.`
  };
});

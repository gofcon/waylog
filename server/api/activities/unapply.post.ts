import { getDb } from '../../utils/db';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const eventIds = body.eventIds as string[];

  if (!eventIds || !Array.isArray(eventIds) || eventIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '취소할 eventIds 배열이 필요합니다.' });
  }

  const db = getDb();

  // 대상 이벤트들 조회
  const placeholders = eventIds.map(() => '?').join(',');
  const events = db.prepare(`
    SELECT * FROM timeline_events
    WHERE id IN (${placeholders})
  `).all(...eventIds) as any[];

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
    db.prepare(`UPDATE timeline_events SET is_hidden = 1, is_applied = 0 WHERE id IN (${placeholders})`).run(...eventIds);

    // 2. 각 날짜의 일기 본문에서 해당 이벤트 관련 라인 제거
    const getJournal = db.prepare('SELECT * FROM journals WHERE date = ?');
    const updateJournal = db.prepare(`
      UPDATE journals
      SET content = ?, updated_at = CURRENT_TIMESTAMP
      WHERE date = ?
    `);

    for (const [date, evList] of eventsByDate.entries()) {
      const journal = getJournal.get(date) as any;
      if (journal && journal.content) {
        let lines = journal.content.split('\n');

        for (const ev of evList) {
          const displayTitle = (ev.custom_title || ev.title || '').trim();
          const evTime = ev.timestamp && ev.timestamp.includes('T') ? ev.timestamp.split('T')[1].substring(0, 5) : '';
          const isGeneric = ['차량 이동', '도보', '이동', '위치 기록', '정지'].includes(ev.title);

          lines = lines.filter((line: string) => {
            // 1. ID가 일치하면 정확히 제거
            if (line.includes(ev.id)) return false;

            // 2. 시간이 포함되어 있고 제목/설명이 일치하는 경우
            if (evTime && line.includes(evTime)) {
              if (displayTitle && line.includes(displayTitle)) return false;
              if (ev.title && line.includes(ev.title)) return false;
              if (ev.description && ev.description.length > 5 && line.includes(ev.description)) return false;
            }

            // 3. 고유한 장소명인 경우에만 단독 제목 매칭으로 제거
            if (!isGeneric) {
              if (displayTitle && line.includes(displayTitle)) return false;
              if (ev.title && line.includes(ev.title)) return false;
            }

            return true;
          });
          unappliedCount++;
        }

        // 연속된 빈 줄 정리 및 잔여 섹션 헤더 정리
        let newContent = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
        if (newContent.endsWith('### 📌 활동 기록에서 반영된 항목')) {
          newContent = newContent.replace('### 📌 활동 기록에서 반영된 항목', '').trim();
        }

        updateJournal.run(newContent, date);
        updatedDates.push(date);
      } else {
        unappliedCount += evList.length;
      }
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

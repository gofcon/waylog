export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const eventIds = body.eventIds as string[];

  if (!eventIds || !Array.isArray(eventIds) || eventIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '적용할 eventIds 배열이 필요합니다.' });
  }

  const db = getDb();

  // 대상 이벤트들 조회
  const placeholders = eventIds.map(() => '?').join(',');
  const events = db.prepare(`
    SELECT * FROM timeline_events
    WHERE id IN (${placeholders})
    ORDER BY timestamp ASC
  `).all(...eventIds) as any[];

  if (events.length === 0) {
    return { success: true, appliedCount: 0, message: '적용할 이벤트를 찾지 못했습니다.' };
  }

  // 날짜별 그룹핑
  const eventsByDate = new Map<string, any[]>();
  for (const ev of events) {
    if (!eventsByDate.has(ev.journal_date)) {
      eventsByDate.set(ev.journal_date, []);
    }
    eventsByDate.get(ev.journal_date)!.push(ev);
  }

  const getJournal = db.prepare('SELECT * FROM journals WHERE date = ?');
  const upsertJournal = db.prepare(`
    INSERT INTO journals (date, title, content, updated_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(date) DO UPDATE SET
      content = excluded.content,
      updated_at = CURRENT_TIMESTAMP
  `);

  let appliedCount = 0;
  const updatedDates: string[] = [];

  const runTx = db.transaction(() => {
    // 1. 숨김 복원(is_hidden = 0) 및 반영 상태(is_applied = 1) 기록
    db.prepare(`UPDATE timeline_events SET is_hidden = 0, is_applied = 1 WHERE id IN (${placeholders})`).run(...eventIds);

    // 2. 일기 본문에 내용 반영
    for (const [date, evList] of eventsByDate.entries()) {
      let currentJournal = getJournal.get(date) as any;
      let content = currentJournal?.content || '';
      let title = currentJournal?.title || `${date} 하루 기록`;

      let addedLines = '';
      for (const ev of evList) {
        const time = ev.timestamp.includes('T') ? ev.timestamp.split('T')[1].substring(0, 5) : '';
        const timeBadge = time ? `**[${time}]** ` : '';
        const displayTitle = (ev.custom_title || ev.title || '').trim();

        let line = '';
        if (ev.category === 'browse' || ev.source === 'chrome') {
          line = `- ${timeBadge}🌐 [${displayTitle}](${ev.description}) <!-- id:${ev.id} -->\n`;
        } else if (ev.category === 'location') {
          line = `- ${timeBadge}📍 **${displayTitle}**${ev.description ? ` (${ev.description})` : ''} <!-- id:${ev.id} -->\n`;
        } else if (ev.amount) {
          line = `- ${timeBadge}💳 **${displayTitle}** (${ev.amount.toLocaleString()}원) <!-- id:${ev.id} -->\n`;
        } else {
          line = `- ${timeBadge}• **${displayTitle}**${ev.description ? ` (${ev.description})` : ''} <!-- id:${ev.id} -->\n`;
        }

        // 이미 본문에 해당 특정 이벤트가 없으면 추가
        if (!content.includes(ev.id)) {
          addedLines += line;
        }
        appliedCount++;
      }

      if (addedLines) {
        if (!content.includes('### 📌 활동 기록에서 반영된 항목')) {
          content = content.trimEnd() + '\n\n### 📌 활동 기록에서 반영된 항목\n' + addedLines;
        } else {
          content = content.trimEnd() + '\n' + addedLines;
        }
      }

      upsertJournal.run(date, title, content.trim());
      updatedDates.push(date);
    }
  });

  runTx();

  return {
    success: true,
    appliedCount,
    updatedDates,
    message: `${appliedCount}개의 활동 항목이 해당 일기(${updatedDates.join(', ')})에 반영되었습니다.`
  };
});

export default defineEventHandler(async () => {
  const db = getDb();

  const journals = db.prepare('SELECT * FROM journals ORDER BY date DESC').all() as any[];
  const allEvents = db.prepare('SELECT * FROM timeline_events ORDER BY timestamp ASC').all() as any[];

  // 날짜별 이벤트 그룹핑
  const eventsByDate = new Map<string, any[]>();
  for (const ev of allEvents) {
    if (!eventsByDate.has(ev.journal_date)) {
      eventsByDate.set(ev.journal_date, []);
    }
    eventsByDate.get(ev.journal_date)!.push(ev);
  }

  const exportFiles: { filename: string; content: string }[] = [];

  for (const j of journals) {
    const events = eventsByDate.get(j.date) || [];
    const totalExpense = events.reduce((sum, e) => sum + (e.amount || 0), 0);

    // Frontmatter 생성
    let md = `---\n`;
    md += `date: "${j.date}"\n`;
    md += `title: "${j.title.replace(/"/g, '\\"')}"\n`;
    md += `weather: "${j.weather || 'sunny'}"\n`;
    md += `mood: "${j.mood || 'good'}"\n`;
    if (j.tags) {
      const tagsList = j.tags.split(',').map((t: string) => `"${t.trim()}"`).join(', ');
      md += `tags: [${tagsList}]\n`;
    }
    md += `total_expense: ${totalExpense}\n`;
    md += `timeline:\n`;
    for (const ev of events) {
      const timeOnly = ev.timestamp.includes('T') ? ev.timestamp.split('T')[1].substring(0, 5) : ev.timestamp;
      md += `  - time: "${timeOnly}"\n`;
      md += `    source: "${ev.source}"\n`;
      md += `    category: "${ev.category}"\n`;
      md += `    title: "${ev.title.replace(/"/g, '\\"')}"\n`;
      if (ev.amount) {
        md += `    amount: ${ev.amount}\n`;
      }
      if (ev.lat && ev.lng) {
        md += `    location: { lat: ${ev.lat}, lng: ${ev.lng} }\n`;
      }
    }
    md += `---\n\n`;

    // 본문 추가
    md += (j.content || '').trim() + '\n';

    exportFiles.push({
      filename: `${j.date}.md`,
      content: md
    });
  }

  return {
    count: exportFiles.length,
    files: exportFiles
  };
});

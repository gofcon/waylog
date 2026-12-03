export default defineEventHandler(async (event) => {
  const db = getDb();
  let session: any = null;
  try {
    session = await auth.api.getSession({ headers: event.headers });
  } catch {
    session = null;
  }
  const activeOrgId = session?.session?.activeOrganizationId || null;

  // 1. 이벤트 집계 (날짜별 이벤트 건수 및 지출 합계 - 활성 조직 및 미숨김 항목)
  let eventSql = `
    SELECT 
      journal_date as date,
      COUNT(id) as event_count,
      SUM(CASE WHEN amount IS NOT NULL THEN amount ELSE 0 END) as total_expense
    FROM timeline_events
    WHERE (is_hidden IS NULL OR is_hidden = 0)
  `;
  const params: any[] = [];
  if (activeOrgId) {
    eventSql += ` AND (
      user_id IN (SELECT userId FROM member WHERE organizationId = ?)
      OR user_id IS NULL
      OR device_id IN (SELECT device_id FROM user_devices WHERE organization_id = ?)
      OR LOWER(device_id) IN (SELECT LOWER(tracker_id) FROM user_devices WHERE organization_id = ?)
    )`;
    params.push(activeOrgId, activeOrgId, activeOrgId);
  }
  eventSql += ` GROUP BY journal_date`;

  const eventStats = db.prepare(eventSql).all(...params) as { date: string; event_count: number; total_expense: number }[];

  const eventMap = new Map<string, { event_count: number; total_expense: number }>();
  for (const e of eventStats) {
    eventMap.set(e.date, { event_count: e.event_count, total_expense: e.total_expense });
  }

  // 2. 일기 정보 (날짜, 제목, 본문 작성 여부, 기분, 날씨)
  const journals = db.prepare(`
    SELECT 
      date,
      title,
      mood,
      weather,
      (CASE WHEN LENGTH(TRIM(content)) > 0 THEN 1 ELSE 0 END) as has_content
    FROM journals
  `).all() as { date: string; title: string; mood: string; weather: string; has_content: number }[];

  const journalMap = new Map<string, typeof journals[0]>();
  for (const j of journals) {
    journalMap.set(j.date, j);
  }

  // 3. 모든 고유 날짜 통합 (일기만 있는 날 + 타임라인 이벤트만 있는 날 모두 포함)
  const allDates = new Set<string>([...eventMap.keys(), ...journalMap.keys()]);
  const summary = Array.from(allDates).map(date => {
    const ev = eventMap.get(date) || { event_count: 0, total_expense: 0 };
    const j = journalMap.get(date) || { title: '', mood: 'good', weather: 'sunny', has_content: 0 };
    return {
      date,
      title: j.title,
      mood: j.mood,
      weather: j.weather,
      has_content: j.has_content,
      event_count: ev.event_count,
      total_expense: ev.total_expense
    };
  }).sort((a, b) => b.date.localeCompare(a.date));

  return { summary };
});

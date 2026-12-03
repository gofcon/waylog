import { randomUUID } from 'node:crypto';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const body = await readBody(event);
  const db = getDb();

  // 웹훅 토큰 검증 (선택적)
  const settingRow = db.prepare("SELECT value FROM settings WHERE key = 'expense_webhook_token'").get() as { value?: string } | undefined;
  const configuredToken = settingRow?.value;

  if (configuredToken && query.token && query.token !== configuredToken) {
    throw createError({ statusCode: 401, statusMessage: '유효하지 않은 웹훅 토큰입니다.' });
  }

  const title = body.title || body.merchant || '카드 결제';
  const amount = Number(body.amount) || 0;
  const timestamp = body.timestamp || new Date().toISOString();
  const dateStr = timestamp.split('T')[0];
  const category = body.category || (amount > 10000 && title.includes('식당') ? 'meal' : 'expense');
  const payMethod = body.payMethod || body.card || '카드';
  const description = body.description || `${payMethod} ${amount.toLocaleString()}원 결제`;

  db.prepare('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)').run(dateStr, '', '');

  const insertEvent = db.prepare(`
    INSERT INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json)
    VALUES (?, ?, ?, 'card', ?, ?, ?, ?, null, null, ?)
  `);

  const eventId = randomUUID();
  insertEvent.run(
    eventId,
    dateStr,
    timestamp,
    category,
    title,
    description,
    amount,
    JSON.stringify({
      merchant: body.merchant || title,
      payMethod,
      rawSms: body.rawSms
    })
  );

  return {
    success: true,
    id: eventId,
    message: `${title} (${amount.toLocaleString()}원) 결제 내역이 등록되었습니다.`
  };
});

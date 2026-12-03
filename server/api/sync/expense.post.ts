import { randomUUID } from 'node:crypto';
import { timingSafeTokenEqual } from '../../utils/security';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const body = (await readBody(event).catch(() => ({}))) || {};
  const db = getDb();

  // 웹훅 토큰 필수 검증 (헤더 우선, 쿼리스트링 폴백)
  const settingRow = db
    .prepare("SELECT value FROM settings WHERE key = 'expense_webhook_token'")
    .get() as { value?: string } | undefined;
  const configuredToken = settingRow?.value?.trim();

  if (!configuredToken) {
    throw createError({
      statusCode: 503,
      statusMessage: '웹훅 보안 토큰이 설정되지 않았습니다. 환경 설정에서 토큰을 먼저 구성해주세요.'
    });
  }

  const authHeader = getHeader(event, 'authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = (getHeader(event, 'x-webhook-token') || '').trim();
  const queryToken = typeof query.token === 'string' ? query.token.trim() : '';
  const providedToken = bearerToken || headerToken || queryToken;

  if (!providedToken || !timingSafeTokenEqual(providedToken, configuredToken)) {
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않거나 누락된 웹훅 토큰입니다.'
    });
  }

  const title = String(body.title || body.merchant || '카드 결제').trim().slice(0, 200);
  const parsedAmount = Number(body.amount);
  const amount = Number.isFinite(parsedAmount) && parsedAmount >= 0 ? Math.round(parsedAmount) : 0;
  const timestamp = typeof body.timestamp === 'string' && body.timestamp.trim()
    ? body.timestamp.trim()
    : new Date().toISOString();
  const dateStr = timestamp.split('T')[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw createError({
      statusCode: 400,
      statusMessage: '유효하지 않은 timestamp 형식입니다. (ISO 8601 필요)'
    });
  }

  const allowedCategories = new Set(['expense', 'meal', 'shopping', 'transport', 'cafe', 'etc']);
  const rawCategory = typeof body.category === 'string' ? body.category.trim() : '';
  const category = allowedCategories.has(rawCategory)
    ? rawCategory
    : (amount > 10000 && title.includes('식당') ? 'meal' : 'expense');
  const payMethod = String(body.payMethod || body.card || '카드').trim().slice(0, 80);
  const description = String(body.description || `${payMethod} ${amount.toLocaleString()}원 결제`).trim().slice(0, 500);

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
      merchant: String(body.merchant || title).trim().slice(0, 200),
      payMethod,
      rawSms: typeof body.rawSms === 'string' ? body.rawSms.slice(0, 1000) : undefined
    })
  );

  return {
    success: true,
    id: eventId,
    message: `${title} (${amount.toLocaleString()}원) 결제 내역이 등록되었습니다.`
  };
});

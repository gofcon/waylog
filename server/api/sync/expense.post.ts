import { timingSafeTokenEqual } from '../../utils/security';
import { ingestExpenseEvent } from '../../utils/expenseIngest';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const body = (await readBody(event).catch(() => ({}))) || {};
  const db = await getDb();

  // 웹훅 토큰 필수 검증 (환경변수 우선, DB settings 폴백)
  const settingRow = await db.get<{ value?: string }>(
    "SELECT value FROM settings WHERE key = 'expense_webhook_token'"
  );
  const configuredToken = process.env.EXPENSE_WEBHOOK_TOKEN?.trim() || settingRow?.value?.trim();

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

  const hasRaw = Boolean(body.rawText || body.rawSms || body.notificationBody || body.notificationTitle);
  const hasStructured = Boolean(body.merchant || body.title || body.amount);
  if (!hasRaw && !hasStructured) {
    throw createError({
      statusCode: 400,
      statusMessage: '결제 정보(merchant/amount) 또는 푸시 원문(rawText/notificationBody)이 필요합니다.'
    });
  }

  // 기기 식별자(tracker_id / device_id)로 가족 사용자 자동 매핑 (선택)
  let resolvedUserId: string | undefined = typeof body.userId === 'string' ? body.userId.trim() : undefined;
  const deviceId = typeof body.deviceId === 'string'
    ? body.deviceId.trim()
    : (typeof body.trackerId === 'string' ? body.trackerId.trim() : undefined);

  if (!resolvedUserId && deviceId) {
    const dev = await db.get<{ user_id?: string }>(
      `
      SELECT user_id FROM user_devices
      WHERE LOWER(device_id) = LOWER(?) OR LOWER(tracker_id) = LOWER(?)
      LIMIT 1
    `,
      [deviceId, deviceId]
    );
    if (dev?.user_id) resolvedUserId = dev.user_id;
  }

  const result = await ingestExpenseEvent(db, {
    title: body.title,
    merchant: body.merchant,
    amount: body.amount,
    payMethod: body.payMethod,
    card: body.card,
    category: body.category,
    description: body.description,
    timestamp: body.timestamp,
    rawText: body.rawText,
    rawSms: body.rawSms,
    notificationTitle: body.notificationTitle,
    notificationBody: body.notificationBody,
    appName: body.appName,
    isCancel: body.isCancel,
    userId: resolvedUserId,
    deviceId,
    lat: typeof body.lat === 'number' ? body.lat : null,
    lng: typeof body.lng === 'number' ? body.lng : null
  });

  const { parsed, matchedLocation, duplicate } = result;
  return {
    success: true,
    duplicate,
    id: result.id,
    parsed: {
      title: parsed.title,
      merchant: parsed.merchant,
      amount: parsed.amount,
      payMethod: parsed.payMethod,
      category: parsed.category,
      dateStr: parsed.dateStr,
      timestamp: parsed.timestamp,
      isCancel: parsed.isCancel
    },
    matchedLocation: matchedLocation ? matchedLocation.title : null,
    message: duplicate
      ? `${parsed.title} (${parsed.amount.toLocaleString()}원) 내역은 이미 등록되어 있습니다.`
      : `${parsed.title} (${parsed.amount.toLocaleString()}원) 결제 내역이 등록되었습니다.${matchedLocation ? ` (위치 연결: ${matchedLocation.title})` : ''}`
  };
});

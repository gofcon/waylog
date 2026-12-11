import { getDb } from '../../utils/db';
import { timingSafeTokenEqual } from '../../utils/security';

/**
 * Meta WhatsApp Cloud API Webhook 검증 엔드포인트 (GET /api/sync/whatsapp)
 * Meta 개발자 콘솔에서 콜백 URL 등록 시 hub.mode, hub.verify_token, hub.challenge를 검증합니다.
 * - 환경변수(WHATSAPP_VERIFY_TOKEN) 우선, 미설정 시 DB settings.whatsapp_verify_token 폴백
 */
export default defineEventHandler(async (event) => {
  let configuredToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || '';
  if (!configuredToken) {
    const db = await getDb();
    const row = await db.get<{ value?: string }>(
      "SELECT value FROM settings WHERE key = 'whatsapp_verify_token'"
    );
    configuredToken = row?.value?.trim() || '';
  }

  if (!configuredToken) {
    throw createError({
      statusCode: 503,
      statusMessage: 'WHATSAPP_VERIFY_TOKEN 환경변수 또는 설정 > 외부 데이터 연동의 확인 토큰이 설정되지 않았습니다.'
    });
  }

  const query = getQuery(event);
  const mode = typeof query['hub.mode'] === 'string' ? query['hub.mode'].trim() : '';
  const verifyToken = typeof query['hub.verify_token'] === 'string' ? query['hub.verify_token'].trim() : '';
  const challenge = typeof query['hub.challenge'] === 'string' ? query['hub.challenge'] : '';

  if (mode === 'subscribe' && challenge && timingSafeTokenEqual(verifyToken, configuredToken)) {
    setHeader(event, 'content-type', 'text/plain; charset=utf-8');
    return challenge;
  }

  throw createError({
    statusCode: 403,
    statusMessage: 'WhatsApp 웹훅 검증 토큰이 일치하지 않습니다.'
  });
});

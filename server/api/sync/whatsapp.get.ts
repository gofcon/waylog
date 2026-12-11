import { timingSafeTokenEqual } from '../../utils/security';

/**
 * Meta WhatsApp Cloud API Webhook 검증 엔드포인트 (GET /api/sync/whatsapp)
 * Meta 개발자 콘솔에서 콜백 URL 등록 시 hub.mode, hub.verify_token, hub.challenge를 검증합니다.
 */
export default defineEventHandler((event) => {
  const configuredToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (!configuredToken) {
    throw createError({
      statusCode: 503,
      statusMessage: 'WHATSAPP_VERIFY_TOKEN 환경변수가 설정되지 않았습니다.'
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

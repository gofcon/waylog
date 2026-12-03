import {
  INTERNAL_ONLY_SETTING_KEYS,
  MASKED_SETTING_KEYS
} from '../../utils/security';

export default defineEventHandler(async () => {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];

  const settings: Record<string, string> = {};
  const secretStatus: Record<string, boolean> = {
    kakao_api_key: Boolean(process.env.KAKAO_REST_API_KEY?.trim()),
    relay_token: Boolean(process.env.RELAY_TOKEN?.trim())
  };

  for (const r of rows) {
    if (INTERNAL_ONLY_SETTING_KEYS.has(r.key)) {
      continue;
    }
    if (MASKED_SETTING_KEYS.has(r.key)) {
      if (r.value && r.value.trim()) {
        secretStatus[r.key] = true;
      }
      // 민감 키는 평문으로 클라이언트에 내려주지 않음
      settings[r.key] = '';
      continue;
    }
    settings[r.key] = r.value;
  }

  // 환경변수에 RELAY_URL이 설정되어 있고 DB에 비어 있으면 안내용으로 표시
  if (!settings.relay_url && process.env.RELAY_URL) {
    settings.relay_url = process.env.RELAY_URL;
  }

  return {
    settings,
    secretStatus,
    envStatus: {
      kakao_api_key: Boolean(process.env.KAKAO_REST_API_KEY?.trim()),
      relay_url: Boolean(process.env.RELAY_URL?.trim()),
      relay_token: Boolean(process.env.RELAY_TOKEN?.trim())
    }
  };
});

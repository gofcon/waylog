import { getDb } from '../../utils/db';
import { normalizeRelayUrl, SECRET_MASK_PLACEHOLDER } from '../../utils/security';

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {};
  const db = getDb();

  let relayUrl = body.url;
  let relayToken = body.token && body.token !== SECRET_MASK_PLACEHOLDER ? String(body.token).trim() : '';

  if (!relayUrl) {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'relay_url'").get() as { value?: string } | undefined;
    relayUrl = row?.value || process.env.RELAY_URL || '';
  }

  if (!relayToken) {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'relay_token'").get() as { value?: string } | undefined;
    relayToken = row?.value || process.env.RELAY_TOKEN || '';
  }

  if (!relayUrl) {
    return {
      success: false,
      message: 'OCI 중계기 서버 주소가 설정되지 않았습니다.'
    };
  }

  relayUrl = normalizeRelayUrl(relayUrl);

  try {
    const healthUrl = `${relayUrl}/health`;
    const healthRes = await $fetch<any>(healthUrl, {
      timeout: 5000,
      headers: {
        'Authorization': `Bearer ${relayToken}`,
        'X-Limit-Token': relayToken
      }
    });

    const stats = healthRes.stats || {};
    const totalPoints = stats.total_points ?? 0;
    const latestTime = stats.latest_timestamp || null;

    let latestTimeKst = '';
    if (latestTime) {
      const d = new Date(latestTime);
      if (!isNaN(d.getTime())) {
        latestTimeKst = new Intl.DateTimeFormat('ko-KR', {
          timeZone: 'Asia/Seoul',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false
        }).format(d);
      }
    }

    return {
      success: true,
      message: `OCI 중계 서버 정상 연결됨 (수집된 위치 데이터: 총 ${totalPoints}건${latestTimeKst ? `, 최신 시각: ${latestTimeKst}` : ''})`,
      totalPoints,
      latestTime,
      latestTimeKst,
      dbSizeKb: stats.db_size_kb
    };
  } catch (err: any) {
    return {
      success: false,
      message: `서버 연결 실패: ${err.message || '서버가 응답하지 않습니다.'}`
    };
  }
});

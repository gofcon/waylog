import { getDb } from '../../utils/db'
import { normalizeRelayUrl, SECRET_MASK_PLACEHOLDER } from '../../utils/security'
import { formatKstKorean } from '#shared/utils/date'

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const db = await getDb()

  let relayUrl = body.url
  let relayToken = body.token && body.token !== SECRET_MASK_PLACEHOLDER ? String(body.token).trim() : ''

  if (!relayUrl) {
    const row = await db.get<{ value?: string }>('SELECT value FROM settings WHERE key = \'relay_url\'')
    relayUrl = row?.value || process.env.RELAY_URL || ''
  }

  if (!relayToken) {
    const row = await db.get<{ value?: string }>('SELECT value FROM settings WHERE key = \'relay_token\'')
    relayToken = row?.value || process.env.RELAY_TOKEN || ''
  }

  if (!relayUrl) {
    return {
      success: false,
      message: 'OCI 중계기 서버 주소가 설정되지 않았습니다.'
    }
  }

  relayUrl = normalizeRelayUrl(relayUrl)

  try {
    const healthUrl = `${relayUrl}/health`
    const healthRes = await $fetch<{
      stats?: {
        total_points?: number
        latest_timestamp?: string | null
        db_size_kb?: number
      }
    }>(healthUrl, {
      timeout: 5000,
      headers: {
        'Authorization': `Bearer ${relayToken}`,
        'X-Limit-Token': relayToken
      }
    })

    const stats = healthRes.stats || {}
    const totalPoints = stats.total_points ?? 0
    const latestTime = stats.latest_timestamp || null

    const latestTimeKst = latestTime ? formatKstKorean(latestTime) : ''

    return {
      success: true,
      message: `OCI 중계 서버 정상 연결됨 (수집된 위치 데이터: 총 ${totalPoints}건${latestTimeKst ? `, 최신 시각: ${latestTimeKst}` : ''})`,
      totalPoints,
      latestTime,
      latestTimeKst,
      dbSizeKb: stats.db_size_kb
    }
  } catch (err: unknown) {
    return {
      success: false,
      message: `서버 연결 실패: ${getErrorMessage(err, '서버가 응답하지 않습니다.')}`
    }
  }
})

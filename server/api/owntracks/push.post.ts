import { getDb } from '../../utils/db'
import { findDeviceByIngestToken } from '../../utils/deviceToken'
import { timingSafeTokenEqual } from '../../utils/security'

/**
 * Vercel/클라우드 직접 수신용 OwnTracks HTTP 모드 엔드포인트
 * - OwnTracks 앱 설정(HTTP Mode URL): https://<your-domain>/api/owntracks/push?token=<기기 토큰>
 * - 기기 토큰(설정 > 기기 등록의 QR·.otrc): 토큰으로 기기·소유자를 확정해 저장 (휴대폰이 보낸 이름은 참고용)
 * - 공용 토큰(OWNTRACKS_INGEST_TOKEN / 관리자 설정): 예전 기기 호환용. 동기화 때 username·device 로 매칭
 * - 또는 헤더: Authorization: Bearer <TOKEN> / X-OwnTracks-Token: <TOKEN> / Basic Auth 비밀번호
 * - OwnTracks 표준 HTTP 응답 포맷에 맞춰 성공 시 JSON 빈 배열([]) 반환
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const db = await getDb()

  const settingRows = await db.all<{ key: string, value?: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'owntracks_ingest_token\', \'owntracks_shared_token_enabled\')'
  )
  const settingValue = (key: string) => settingRows.find(r => r.key === key)?.value?.trim() || ''
  // 관리자가 공용 토큰 수신을 끄면 기기별 토큰만 허용 (모든 기기를 새 QR 로 바꾼 뒤)
  const sharedTokenEnabled = settingValue('owntracks_shared_token_enabled') !== 'false'
  const envIngestToken = sharedTokenEnabled ? process.env.OWNTRACKS_INGEST_TOKEN?.trim() || '' : ''
  const envRelayToken = sharedTokenEnabled ? process.env.RELAY_TOKEN?.trim() || '' : ''
  const dbIngestToken = sharedTokenEnabled ? settingValue('owntracks_ingest_token') : ''

  // 허용 토큰 후보:
  // - OWNTRACKS_INGEST_TOKEN 환경변수가 명시된 경우 최우선 + DB UI 토큰도 일치 허용(비어있지 않으면)
  // - 미설정 시 DB의 owntracks_ingest_token(웹 UI 복사 URL)과 RELAY_TOKEN 모두 허용
  const validTokens = Array.from(
    new Set([envIngestToken, dbIngestToken, envRelayToken].filter(Boolean))
  )

  // 토큰 추출: Bearer, X-OwnTracks-Token, Basic Auth 비밀번호, ?token= 모두 후보로 검사
  // (OwnTracks '식별'에 예전 비밀번호가 남아 있어도 URL의 ?token= 이 유효하면 정상 통과)
  const authHeader = getHeader(event, 'authorization') || ''
  let headerAuthToken = ''
  if (authHeader.startsWith('Bearer ')) {
    headerAuthToken = authHeader.slice(7).trim()
  } else if (authHeader.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8')
      const colonIdx = decoded.indexOf(':')
      if (colonIdx >= 0) {
        headerAuthToken = decoded.slice(colonIdx + 1).trim()
      }
    } catch { /* ignore */ }
  }

  const customHeaderToken = (getHeader(event, 'x-owntracks-token') || getHeader(event, 'x-limit-token') || '').trim()
  const queryToken = typeof query.token === 'string' ? query.token.trim() : ''
  const providedCandidates = [queryToken, customHeaderToken, headerAuthToken].filter(Boolean)

  // 1순위: 기기 토큰 → 기기·소유자 확정
  let ingestDevice: Awaited<ReturnType<typeof findDeviceByIngestToken>> = null
  for (const provided of providedCandidates) {
    ingestDevice = await findDeviceByIngestToken(db, provided)
    if (ingestDevice) break
  }
  // 2순위: 공용 토큰 (예전 기기 호환)
  const isAuthorized = Boolean(ingestDevice) || providedCandidates.some(provided =>
    validTokens.some(valid => timingSafeTokenEqual(provided, valid))
  )

  if (!isAuthorized) {
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않거나 누락된 OwnTracks 수신 토큰입니다.'
    })
  }

  const rawBody = await readBody(event).catch(() => null)
  if (!rawBody) {
    return []
  }

  const packets: Record<string, unknown>[] = Array.isArray(rawBody) ? rawBody : [rawBody]
  const headerUser = (getHeader(event, 'x-limit-u') || '').trim()
  const headerDevice = (getHeader(event, 'x-limit-d') || '').trim()

  const statements: { sql: string, args: SqlArg[] }[] = []

  for (const pkt of packets) {
    if (!pkt || typeof pkt !== 'object') continue
    // location 패킷만 저장 (status, lwt, transition 등은 200 []로 정상 무시)
    if (pkt._type && pkt._type !== 'location') continue

    const lat = Number(pkt.lat)
    const lng = Number(pkt.lon ?? pkt.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
      continue
    }

    const tstNum = Number(pkt.tst)
    const tsIso = Number.isFinite(tstNum) && tstNum > 0
      ? new Date(tstNum < 1e12 ? tstNum * 1000 : tstNum).toISOString()
      : (typeof pkt.timestamp === 'string' && pkt.timestamp ? pkt.timestamp : new Date().toISOString())

    const tid = typeof pkt.tid === 'string' ? pkt.tid.trim() : ''
    let username = headerUser || (typeof pkt.username === 'string' ? pkt.username.trim() : '')
    let deviceId = headerDevice || (typeof pkt.device === 'string' ? pkt.device.trim() : '')

    if (typeof pkt.topic === 'string' && pkt.topic.includes('/')) {
      const parts = pkt.topic.split('/')
      if (!username && parts[1]) username = parts[1].trim()
      if (!deviceId && parts[2]) deviceId = parts[2].trim()
    }

    const enrichedRaw = {
      ...pkt,
      ...(username ? { username } : {}),
      ...(deviceId ? { device: deviceId } : {})
    }

    statements.push({
      sql: `
        INSERT INTO owntracks_points (
          source, timestamp, lat, lng, accuracy, altitude, speed, battery,
          device_id, tracker_id, username, raw_json, user_id, user_device_id
        ) VALUES ('owntracks', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        tsIso,
        lat,
        lng,
        Number.isFinite(Number(pkt.acc)) ? Number(pkt.acc) : null,
        Number.isFinite(Number(pkt.alt)) ? Number(pkt.alt) : null,
        Number.isFinite(Number(pkt.vel)) ? Number(pkt.vel) : null,
        Number.isFinite(Number(pkt.batt)) ? Math.round(Number(pkt.batt)) : null,
        ingestDevice?.device_id || deviceId || tid || 'owntracks',
        tid,
        username,
        JSON.stringify(enrichedRaw),
        ingestDevice?.user_id ?? null,
        ingestDevice?.id ?? null
      ]
    })
  }

  if (statements.length > 0) {
    await db.batch(statements)
  }

  // OwnTracks HTTP 프로토콜 표준: 성공 시 빈 배열 반환
  return []
})

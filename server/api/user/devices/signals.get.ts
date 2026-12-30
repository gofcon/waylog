import { getDb } from '../../../utils/db'
import { formatKstKorean, formatTimeAgo } from '#shared/utils/date'
import type { DeviceSignal, UserDevice } from '#shared/types/domain'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const db = await getDb()

  // 1. OCI 중계 서버 설정 조회
  const rows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'relay_url\', \'relay_token\')'
  )
  const settingsMap: Record<string, string> = {}
  for (const r of rows) settingsMap[r.key] = r.value

  const relayUrl = (settingsMap.relay_url || process.env.RELAY_URL || '').replace(/\/+$/, '')
  const relayToken = settingsMap.relay_token || process.env.RELAY_TOKEN || ''

  // 2. 최근 48시간 데이터 수집 (직접 수신 DB gps_points + OCI 중계기 병합)
  const sinceMs = Date.now() - 48 * 60 * 60 * 1000
  const since = new Date(sinceMs).toISOString()
  const rawLocations: { timestamp: string, lat: number, lng: number, battery?: number | null, device_id?: string | null, tracker_id?: string | null, username?: string | null, raw_json?: string | Record<string, unknown> | null }[] = []

  try {
    const directRows = await db.all<Omit<(typeof rawLocations)[number], 'timestamp'> & { timestamp: number }>(
      `SELECT timestamp, lat, lng, battery, device_id, tracker_id, username, raw_json
       FROM gps_points
       WHERE timestamp >= ?
       ORDER BY timestamp DESC
       LIMIT 300`,
      [sinceMs]
    )
    rawLocations.push(...directRows.map(row => ({ ...row, timestamp: new Date(row.timestamp).toISOString() })))
  } catch { /* ignore */ }

  if (relayUrl) {
    try {
      const res = await $fetch<{ locations?: (typeof rawLocations) }>(`${relayUrl}/api/locations?since=${encodeURIComponent(since)}&limit=500`, {
        timeout: 6000,
        headers: {
          'Authorization': `Bearer ${relayToken}`,
          'X-Limit-Token': relayToken
        }
      })
      if (Array.isArray(res.locations)) {
        rawLocations.push(...res.locations)
      }
    } catch (err: unknown) {
      if (rawLocations.length === 0) {
        return {
          success: false,
          message: `중계 서버 통신 실패: ${getErrorMessage(err, '응답 없음')}`,
          signals: []
        }
      }
    }
  } else if (rawLocations.length === 0) {
    return {
      success: true,
      count: 0,
      message: '최근 48시간 내 수신된 GPS 신호가 없습니다.',
      signals: []
    }
  }

  // 3. 등록된 기기 목록 조회 (매칭 정보 확인용)
  const registeredDevices = await db.all<UserDevice>(`
    SELECT 
      d.id,
      d.user_id,
      d.organization_id,
      d.owntracks_username,
      d.device_id,
      d.tracker_id,
      d.device_name,
      ${PERSONAL_COLOR_SQL} as color,
      u.name as user_name
    FROM user_devices d
    LEFT JOIN user u ON d.user_id = u.id
  `)

  // 4. 최근 패킷에서 기기/신호별 최신 상태 집계 (역순 정렬하여 최신순)
  rawLocations.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

  const signalMap = new Map<string, DeviceSignal>()

  for (const loc of rawLocations) {
    let tid = ''
    let username = ''
    let deviceId = loc.device_id || ''
    let battery = loc.battery ?? null

    if (loc.raw_json) {
      try {
        const parsed = typeof loc.raw_json === 'string' ? JSON.parse(loc.raw_json) : loc.raw_json
        if (parsed.tid) tid = String(parsed.tid).trim()
        if (parsed.batt !== undefined) battery = parsed.batt
        if (parsed.topic) {
          const parts = String(parsed.topic).split('/')
          if (parts.length >= 2) username = parts[1]
          if (parts.length >= 3) deviceId = parts[2]
        }
        if (parsed.username && !username) username = String(parsed.username)
        if (parsed.device && !deviceId) deviceId = String(parsed.device)
      } catch {
        // ignore
      }
    }

    // 고유 키: TID 우선, 없으면 username+device
    const signalKey = (tid || `${username}:${deviceId}` || 'unknown').toLowerCase()
    if (!signalMap.has(signalKey)) {
      // 등록된 기기 매칭 여부 확인
      const matchedDevice = registeredDevices.find((d) => {
        const d_tid = (d.tracker_id || '').toLowerCase()
        const d_uName = (d.owntracks_username || '').toLowerCase()
        const d_dId = (d.device_id || '').toLowerCase()

        if (tid && d_tid && d_tid === tid.toLowerCase()) return true
        if (username && deviceId && d_uName === username.toLowerCase() && d_dId === deviceId.toLowerCase()) return true
        return false
      })

      signalMap.set(signalKey, {
        key: signalKey,
        tid: tid || '미지정',
        tidUpper: (tid || '').toUpperCase(),
        username: username || 'me',
        deviceId: deviceId || 'me',
        battery,
        lat: loc.lat,
        lng: loc.lng,
        timestamp: loc.timestamp,
        timestampKst: formatKstKorean(loc.timestamp),
        timeAgo: formatTimeAgo(loc.timestamp),
        isRegistered: !!matchedDevice,
        matchedDevice: matchedDevice
          ? {
              id: matchedDevice.id,
              name: matchedDevice.device_name,
              userName: matchedDevice.user_name,
              color: matchedDevice.color
            }
          : null
      })
    }
  }

  const signals = Array.from(signalMap.values())

  // 5. 특정 TID 쿼리가 전달된 경우 일치 여부 확인
  const queryTid = query.tid ? String(query.tid).trim().toLowerCase() : ''
  let matchResult = null
  if (queryTid) {
    const matched = signals.find(s => s.tid.toLowerCase() === queryTid)
    if (matched) {
      matchResult = {
        found: true,
        signal: matched,
        message: `신호 감지됨! (수신 시각: ${matched.timeAgo}, 배터리: ${matched.battery ?? '?'}%)`
      }
    } else {
      matchResult = {
        found: false,
        message: `최근 수신된 신호 중 '${queryTid.toUpperCase()}' TID를 찾을 수 없습니다.`
      }
    }
  }

  return {
    success: true,
    count: signals.length,
    signals,
    queryMatch: matchResult
  }
})

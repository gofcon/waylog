import { normalizeRelayUrl, SECRET_MASK_PLACEHOLDER } from './security'
import { createHash } from 'node:crypto'
import { getDb, type WaylogQueryRunner } from './db'
import { apiError } from './apiError'
import type { z } from 'zod'
import type { relaySyncSchema } from '#shared/schemas/settings'
import { resolveRelayTarget } from './relayTarget'
import { cleanGpsPoints, clusterGpsSegments, removeGpsSpikes, type RawLocationPoint } from './gpsSegments'
import {
  kstLocalToMs,
  parseStoredGpsEvent,
  planGpsEventChanges,
  pointMs,
  segmentCenter,
  type StoredGpsEvent,
  type StoredGpsEventRow
} from './gpsReconcile'
import { extractPointIdentity, resolvePointOwner, type PointIdentity } from './gpsDeviceMatch'
import { markEventsApplied, resolveJournalOwner, updateJournalContent } from './journalStore'
import { reverseGeocode } from './geocoding'
import {
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  hasEventInJournalContent
} from './journalSync'
import { isValidDateStr, toKstLocalIso, toKstTime } from '#shared/utils/date'
import { distanceMeters } from '#shared/utils/geo'
import { tryAutoLinkNodes } from './nodeLinks'

// 이벤트 고유 ID 생성 (중복 적재 방지용 MD5 해시, 사용자/기기별 고유성 보장)
function generateEventId(source: string, timestamp: string, title: string, lat?: number | null, lng?: number | null, userOrDevice?: string): string {
  const raw = `${source}:${userOrDevice || ''}:${timestamp}:${title}:${lat ? lat.toFixed(4) : ''}:${lng ? lng.toFixed(4) : ''}`
  return createHash('md5').update(raw).digest('hex')
}

const DIRECT_POINT_LIMIT = 20000
const DIRECT_POINT_COLUMNS = 'id, source, timestamp, lat, lng, accuracy, altitude, speed, battery, device_id, raw_json, user_id, user_device_id'

const directPointKey = (pt: Pick<RawLocationPoint, 'timestamp' | 'device_id' | 'lat' | 'lng'>) =>
  `${pt.timestamp}|${pt.device_id || ''}|${pt.lat}|${pt.lng}`

export interface GpsSyncActor {
  userId: string
  /** 기기 이름이 겹칠 때 먼저 볼 조직 */
  activeOrgId?: string | null
}

/** 직접 수신 좌표(owntracks_points)와 중계기 좌표를 방문·이동 기록으로 변환 — 동기화 버튼과 웹훅 공용 */
export async function syncGpsPoints(body: z.output<typeof relaySyncSchema>, actor: GpsSyncActor) {
  const db = await getDb()
  const activeOrgId = actor.activeOrgId || null

  // 1. 설정값 조회 (중계기 URL, 토큰, 마지막 동기화 시각, 카카오 키)
  const rows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'relay_url\', \'relay_token\', \'relay_last_synced_at\', \'relay_points_synced_at\', \'owntracks_last_point_id\', \'kakao_api_key\')'
  )
  const settingsMap: Record<string, string> = {}
  for (const r of rows) settingsMap[r.key] = r.value

  const { url: relayUrl, token: relayToken } = resolveRelayTarget({
    requestUrl: body.url ? normalizeRelayUrl(body.url) : '',
    requestToken: body.token && body.token !== SECRET_MASK_PLACEHOLDER ? body.token : '',
    storedUrl: normalizeRelayUrl(settingsMap.relay_url || process.env.RELAY_URL || ''),
    storedToken: settingsMap.relay_token || process.env.RELAY_TOKEN || ''
  })

  const isFullSync = body.fullSync
  const targetDate = body.date
  if (targetDate && !isValidDateStr(targetDate)) {
    throw apiError(400, 'INVALID_INPUT', '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)', { field: 'date', message: 'YYYY-MM-DD' })
  }

  const prevSyncedAt = settingsMap.relay_last_synced_at || ''
  // 중계기 좌표는 DB 도착 순서를 알 수 없어 측정 시각으로 이어 받는다 (직접 수신 좌표와 따로 관리)
  const initialSince = (isFullSync || targetDate)
    ? ''
    : (body.since || settingsMap.relay_points_synced_at || prevSyncedAt)
  // 직접 수신 좌표는 DB 에 들어온 순서(id)로 이어 받는다: 늦게 도착해 측정 시각이 과거여도 빠지지 않음
  const isIncremental = !isFullSync && !targetDate && !body.since
  const prevPointId = Number(settingsMap.owntracks_last_point_id) || 0
  const kakaoApiKey = (await getKakaoApiKey()) || settingsMap.kakao_api_key

  // 2. GPS 원시 좌표 수집 (직접 수신 DB owntracks_points + OCI 중계기 병합 지원)
  const PAGE_SIZE = 5000
  const MAX_PAGES = 20
  const rawLocations: RawLocationPoint[] = []
  const seenPointKeys = new Set<string>()

  // 2-A. Vercel 직접 수신(POST /api/owntracks/push)으로 저장된 자체 owntracks_points 조회
  const maxIdRow = await db.get<{ id: number | null }>('SELECT MAX(id) AS id FROM owntracks_points')
  let directCursorId = Number(maxIdRow?.id) || 0
  let hasMore = false

  let directFilter = 'id <= ?'
  const directParams: SqlArg[] = [directCursorId]
  if (targetDate) {
    directFilter += ' AND timestamp >= ? AND timestamp <= ?'
    directParams.push(
      new Date(`${targetDate}T00:00:00+09:00`).toISOString(),
      new Date(`${targetDate}T23:59:59.999+09:00`).toISOString()
    )
  } else if (isIncremental && prevPointId) {
    directFilter += ' AND id > ?'
    directParams.push(prevPointId)
  } else if (body.since || (isIncremental && prevSyncedAt)) {
    // id 커서가 아직 없는 첫 동기화는 예전 기준(측정 시각)으로 이어 받음
    directFilter += ' AND timestamp > ?'
    directParams.push(body.since || prevSyncedAt)
  }
  const directPoints = await db.all<RawLocationPoint>(
    `SELECT ${DIRECT_POINT_COLUMNS} FROM owntracks_points WHERE ${directFilter} ORDER BY id ASC LIMIT ${DIRECT_POINT_LIMIT}`,
    directParams
  )
  if (directPoints.length === DIRECT_POINT_LIMIT) {
    directCursorId = directPoints[directPoints.length - 1]!.id
    hasMore = true
  }

  // OwnTracks 는 움직임이 없으면 같은 좌표를 다시 보내므로, 이미 처리한 좌표의 반복은 새 좌표로 보지 않음
  if (isIncremental && prevPointId && directPoints.length > 0) {
    const times = directPoints.map(p => p.timestamp).sort()
    const processed = await db.all<RawLocationPoint>(
      'SELECT timestamp, device_id, lat, lng FROM owntracks_points WHERE id <= ? AND timestamp >= ? AND timestamp <= ?',
      [prevPointId, times[0], times[times.length - 1]]
    )
    for (const pt of processed) seenPointKeys.add(directPointKey(pt))
  }
  for (const pt of directPoints) {
    const key = directPointKey(pt)
    if (!seenPointKeys.has(key)) {
      seenPointKeys.add(key)
      rawLocations.push(pt)
    }
  }

  // 날짜 지정·since 동기화는 다른 좌표를 건너뛰게 할 수 있으므로 커서를 옮기지 않음
  const shouldAdvanceCursor = !targetDate && !body.since
  const saveSetting = (runner: WaylogQueryRunner, key: string, value: string) => runner.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value]
  )
  let relayLatestAt = ''
  const saveCursors = async (runner: WaylogQueryRunner) => {
    if (!shouldAdvanceCursor) return
    if (directCursorId > 0) await saveSetting(runner, 'owntracks_last_point_id', String(directCursorId))
    if (relayLatestAt) await saveSetting(runner, 'relay_points_synced_at', relayLatestAt)
  }

  let cursorSince = initialSince
  let pagesFetched = 0

  if (!relayUrl && rawLocations.length === 0) {
    await saveCursors(db)
    return {
      success: true,
      count: 0,
      totalPoints: 0,
      eventsCreated: 0,
      visitsCount: 0,
      activitiesCount: 0,
      pagesFetched: 0,
      hasMore: false,
      message: targetDate
        ? `${targetDate} 날짜에 가져올 GPS 위치 데이터가 없습니다.`
        : '새로 수신된 GPS 위치 데이터가 없습니다. (OCI 중계기 URL이 설정되지 않았거나 자체 직접 수신 데이터가 없습니다.)'
    }
  }

  // 2-B. OCI 중계 서버가 설정되어 있는 경우 중계기에서도 분할 수집
  for (let page = 0; relayUrl && page < MAX_PAGES; page++) {
    const queryParams = new URLSearchParams({
      token: relayToken,
      limit: String(PAGE_SIZE)
    })
    if (cursorSince) {
      queryParams.set('since', cursorSince)
    }
    if (targetDate) {
      queryParams.set('date', targetDate)
    }

    let locationResponse: { locations?: RawLocationPoint[] }
    try {
      locationResponse = await $fetch<{ locations?: RawLocationPoint[] }>(`${relayUrl}/api/locations?${queryParams.toString()}`, {
        timeout: 15000,
        headers: {
          'Authorization': `Bearer ${relayToken}`,
          'X-Limit-Token': relayToken
        }
      })
    } catch (err: unknown) {
      throw createError({
        statusCode: 502,
        statusMessage: `OCI 중계기 서버 통신 실패 (${page + 1}페이지): ${getErrorMessage(err, '서버 응답 없음')}`
      })
    }

    pagesFetched++
    const batch: RawLocationPoint[] = Array.isArray(locationResponse?.locations)
      ? locationResponse.locations
      : []

    let newInBatch = 0
    let maxTsStr = ''
    let maxTsMs = -Infinity

    for (const pt of batch) {
      const ptKey = pt.id != null
        ? `id:${pt.id}`
        : `pt:${pt.timestamp}:${pt.lat}:${pt.lng}:${pt.device_id || ''}`
      if (!seenPointKeys.has(ptKey)) {
        seenPointKeys.add(ptKey)
        rawLocations.push(pt)
        newInBatch++
      }
      if (pt.timestamp) {
        const ms = new Date(pt.timestamp).getTime()
        if (!isNaN(ms) && ms > maxTsMs) {
          maxTsMs = ms
          maxTsStr = pt.timestamp
        }
      }
    }

    if (maxTsStr && (!relayLatestAt || maxTsMs > new Date(relayLatestAt).getTime())) {
      relayLatestAt = maxTsStr
    }

    if (batch.length < PAGE_SIZE || newInBatch === 0) {
      break
    }

    if (!maxTsStr || maxTsStr === cursorSince) {
      break
    }

    if (page === MAX_PAGES - 1) {
      hasMore = true
      break
    }

    cursorSince = maxTsStr
  }

  if (rawLocations.length === 0) {
    await saveCursors(db)
    return {
      success: true,
      count: 0,
      totalPoints: 0,
      eventsCreated: 0,
      visitsCount: 0,
      activitiesCount: 0,
      pagesFetched,
      hasMore: false,
      message: targetDate
        ? `${targetDate} 날짜에 가져올 위치 데이터가 없습니다.`
        : '새로 가져올 위치 데이터가 없습니다. (이미 최신 상태)'
    }
  }

  // 3. 유효성 검증, 저정확도 GPS 노이즈(>200m) 제거 및 시간순 정렬
  const validPoints = cleanGpsPoints(rawLocations)

  if (validPoints.length === 0) {
    await saveCursors(db)
    return {
      success: true,
      count: 0,
      message: '유효한 GPS 좌표가 없습니다.'
    }
  }

  interface RegisteredDeviceRow {
    id: string
    user_id: string
    organization_id?: string | null
    owntracks_username?: string | null
    device_id?: string | null
    tracker_id?: string | null
    device_name?: string | null
    color?: string | null
    user_name?: string | null
    user_image?: string | null
  }

  // 4. 등록된 가족 기기 목록 조회 (활성 조직의 기기 우선 매칭)
  const registeredDevices = await db.all<RegisteredDeviceRow>(
    `
    SELECT 
      d.id,
      d.user_id,
      d.organization_id,
      d.owntracks_username,
      d.device_id,
      d.tracker_id,
      d.device_name,
      ${PERSONAL_COLOR_SQL} as color,
      u.name as user_name,
      u.image as user_image
    FROM user_devices d
    LEFT JOIN user u ON d.user_id = u.id
    ORDER BY 
      CASE WHEN ? IS NOT NULL AND d.organization_id = ? THEN 0 ELSE 1 END,
      d.created_at DESC
  `,
    [activeOrgId, activeOrgId]
  )

  // 5. 기기/사용자별 포인트 그룹화 (서로 다른 가족 구성원의 경로가 엉키지 않도록 분리 클러스터링)
  const groupedPoints = new Map<string, {
    matchedDevice: RegisteredDeviceRow | null
    userId: string
    identity: PointIdentity
    points: RawLocationPoint[]
  }>()
  // 등록 기기와 매칭되지 않은 좌표: 동기화한 사람에게 붙이지 않고 원본(owntracks_points)에 남김
  // (기기를 등록한 뒤 전체 재동기화하면 반영)
  let unassignedPoints = 0

  const resolveGroup = (pt: RawLocationPoint) => {
    const identity = extractPointIdentity(pt)
    const owner = resolvePointOwner(pt, identity, registeredDevices)
    if (!owner) return null
    const groupKey = owner.device ? `device:${owner.device.id}` : `user:${owner.userId}:${identity.deviceId || identity.trackerId || 'default'}`
    return { groupKey, owner, identity }
  }

  for (const pt of validPoints) {
    const resolved = resolveGroup(pt)
    if (!resolved) {
      unassignedPoints++
      continue
    }
    const { groupKey, owner, identity } = resolved

    if (!groupedPoints.has(groupKey)) {
      groupedPoints.set(groupKey, {
        matchedDevice: owner.device,
        userId: owner.userId,
        identity,
        points: []
      })
    }
    groupedPoints.get(groupKey)!.points.push(pt)
  }

  interface StoredEventRow extends StoredGpsEventRow {
    journal_date: string
    title: string
    custom_title?: string | null
    description?: string | null
    is_hidden?: number | null
    device_id?: string | null
  }
  const STORED_EVENT_COLUMNS = 'id, journal_date, timestamp, title, custom_title, description, lat, lng, metadata_json, is_hidden, device_id'
  const registeredDeviceIds = new Set(registeredDevices.map(d => d.device_id).filter(Boolean))

  /**
   * 새 좌표 앞뒤의 저장된 기록과 좌표를 불러온다
   * - 시작: 가장 이른 새 좌표 직전의 방문 (그 방문부터 다시 계산해야 이어지는 이동·체류가 맞음)
   * - 끝: 가장 늦은 새 좌표 다음 방문까지 (그 뒤 기록은 영향 없음), 없으면 최신까지
   */
  const loadGroupContext = async (groupKey: string, userId: string, deviceId: string | null, newPoints: RawLocationPoint[]) => {
    const minNewMs = pointMs(newPoints[0]!)
    const maxNewMs = pointMs(newPoints[newPoints.length - 1]!)
    // 같은 사용자의 다른 등록 기기 기록은 제외 (예전에 등록했던 기기 이름은 같은 휴대폰으로 봄)
    const isSameDevice = (row: StoredEventRow) =>
      !row.device_id || row.device_id === deviceId || !registeredDeviceIds.has(row.device_id)
    const toStored = (rows: StoredEventRow[]) => rows.filter(isSameDevice)
      .map(row => ({ row, stored: parseStoredGpsEvent(row) }))
      .filter((e): e is { row: StoredEventRow, stored: StoredGpsEvent } => e.stored !== null)

    const before = toStored(await db.all<StoredEventRow>(
      `SELECT ${STORED_EVENT_COLUMNS} FROM timeline_events
       WHERE source = 'owntracks' AND user_id = ? AND timestamp <= ?
       ORDER BY timestamp DESC LIMIT 50`,
      [userId, toKstLocalIso(minNewMs)]
    ))
    const startMs = before.find(e => e.stored.type === 'visit' && e.stored.startMs <= minNewMs)?.stored.startMs ?? minNewMs

    const after = toStored(await db.all<StoredEventRow>(
      `SELECT ${STORED_EVENT_COLUMNS} FROM timeline_events
       WHERE source = 'owntracks' AND user_id = ? AND timestamp >= ?
       ORDER BY timestamp ASC`,
      [userId, toKstLocalIso(Math.min(startMs, minNewMs))]
    ))
    const endMs = after.find(e => e.stored.type === 'visit' && e.stored.startMs > maxNewMs)?.stored.endMs ?? Infinity
    const events = after.filter(e => e.stored.startMs <= endMs)

    const contextPoints = await db.all<RawLocationPoint>(
      `SELECT ${DIRECT_POINT_COLUMNS} FROM owntracks_points
       WHERE id <= ? AND timestamp >= ? ${Number.isFinite(endMs) ? 'AND timestamp <= ?' : ''}`,
      [directCursorId, new Date(startMs).toISOString(), ...(Number.isFinite(endMs) ? [new Date(endMs + 999).toISOString()] : [])]
    )
    const newKeys = new Set(newPoints.map(directPointKey))
    const merged = new Map(newPoints.map(p => [directPointKey(p), p]))
    for (const pt of contextPoints) {
      const key = directPointKey(pt)
      if (!merged.has(key) && resolveGroup(pt)?.groupKey === groupKey) merged.set(key, pt)
    }
    return {
      events,
      points: cleanGpsPoints([...merged.values()]),
      isNew: (pt: RawLocationPoint) => newKeys.has(directPointKey(pt))
    }
  }

  // 6. 세그먼트 생성 및 역지오코딩 사전 준비 (트랜잭션 외부에서 비동기 API 호출 완료)

  interface PreparedEvent {
    type: 'visit' | 'activity'
    /** 이미 저장된 기록의 시간·경로만 고치는 경우 */
    existing?: StoredEventRow
    eventId: string
    journalDate: string
    startTime: string
    title: string
    description: string
    lat: number
    lng: number
    metaJson: string
    assignedUserId: string | null
    assignedDeviceId: string | null
    durationMin: number
  }

  const preparedEvents: PreparedEvent[] = []
  let visitsCount = 0
  let activitiesCount = 0
  const userStats = new Map<string, { name: string, count: number }>()

  for (const [groupKey, group] of groupedPoints.entries()) {
    const rawPts = group.points
    if (rawPts.length === 0) continue

    const matchedDevice = group.matchedDevice
    const assignedUserId: string | null = group.userId
    const assignedDeviceId = matchedDevice?.device_id || group.identity.deviceId || null
    const userDisplayName = matchedDevice?.user_name || matchedDevice?.device_name || group.identity.username || '가족'
    const userColor = matchedDevice?.color || DEFAULT_PERSONAL_COLOR

    // 새 좌표 직전의 방문부터 다시 계산: GPS 튐(A -> 먼 곳 B -> 다시 A 복귀) 제거 후 방문/이동 분할
    const context = await loadGroupContext(groupKey, group.userId, assignedDeviceId, rawPts)
    const pts = removeGpsSpikes(context.points)
    const segments = clusterGpsSegments(pts).filter((seg) => {
      // 실내 GPS 드리프트로 제자리 왕복(출발~도착 100m 미만 & 소수 포인트)한 유령 이동 세그먼트는 제외
      const first = seg.points[0]!
      const last = seg.points[seg.points.length - 1]!
      return seg.type === 'visit' || seg.points.length > 5 || distanceMeters(first.lat, first.lng, last.lat, last.lng) >= 100
    })

    const changes = planGpsEventChanges(segments, context.events.map(e => e.stored), context.points, context.isNew)
    const storedRows = new Map(context.events.map(e => [e.row.id, e.row]))

    const statName = userStats.get(userDisplayName) || { name: userDisplayName, count: 0 }
    statName.count += rawPts.length
    userStats.set(userDisplayName, statName)

    // 바뀐 방문·이동만 페이로드 준비 (역지오코딩은 새 방문만)
    for (const change of changes) {
      const existing = change.kind === 'insert' ? undefined : storedRows.get(change.id)

      if (change.kind === 'visit-time') {
        if (!existing) continue
        const meta = JSON.parse(existing.metadata_json || '{}')
        const startTime = toKstLocalIso(change.startMs)
        const durationMin = Math.max(1, Math.round((change.endMs - change.startMs) / 60000))
        preparedEvents.push({
          type: 'visit',
          existing,
          eventId: existing.id,
          journalDate: existing.journal_date,
          // 사용자가 고친 시각은 그대로
          startTime: kstLocalToMs(String(meta.startTime || existing.timestamp)) === change.startMs ? existing.timestamp : startTime,
          title: existing.title,
          description: existing.description || '',
          lat: Number(existing.lat),
          lng: Number(existing.lng),
          metaJson: JSON.stringify({
            ...meta,
            startTime,
            endTime: toKstLocalIso(change.endMs),
            durationMinutes: durationMin,
            pointCount: change.pointCount
          }),
          assignedUserId,
          assignedDeviceId,
          durationMin
        })
        visitsCount++
        continue
      }

      const segType = change.kind === 'insert' ? change.segment.type : 'activity'
      const segPts = change.kind === 'insert' ? change.segment.points : change.points
      if (segPts.length === 0) continue

      const startKst = toKstTime(segPts[0].timestamp)
      const endKst = toKstTime(segPts[segPts.length - 1].timestamp)
      const startTime = startKst.localIso
      const endTime = endKst.localIso
      const startMs = new Date(segPts[0].timestamp).getTime()
      const endMs = new Date(segPts[segPts.length - 1].timestamp).getTime()
      const durationMin = Math.max(1, Math.round((endMs - startMs) / 60000))
      const journalDate = startKst.dateStr

      const deviceDiscriminator = matchedDevice ? matchedDevice.id : (assignedDeviceId || 'dev')

      if (segType === 'visit') {
        const { lat: avgLat, lng: avgLng } = segmentCenter(segPts)
        const battPts = segPts.filter(p => p.battery != null)
        const avgBatt = battPts.length > 0
          ? Math.round(battPts.reduce((sum, p) => sum + (p.battery || 0), 0) / battPts.length)
          : null

        let placeTitle = '방문 장소'
        let placeAddress = ''
        try {
          const geo = await reverseGeocode(avgLat, avgLng, kakaoApiKey, assignedUserId)
          if (geo && geo.title) {
            placeTitle = geo.title
            placeAddress = geo.address
          }
        } catch (err: unknown) {
          console.warn('역지오코딩 실패:', getErrorMessage(err))
        }

        const eventId = generateEventId('owntracks', startTime, placeTitle, avgLat, avgLng, deviceDiscriminator)
        const metaJson = JSON.stringify({
          placeId: null,
          semanticType: 'VISIT',
          startTime,
          endTime,
          durationMinutes: durationMin,
          pointCount: segPts.length,
          battery: avgBatt,
          rawLocation: { lat: avgLat, lng: avgLng },
          user: {
            id: assignedUserId,
            name: userDisplayName,
            image: matchedDevice?.user_image || null,
            deviceName: matchedDevice?.device_name || assignedDeviceId,
            color: userColor
          }
        })

        preparedEvents.push({
          type: 'visit',
          eventId,
          journalDate,
          startTime,
          title: placeTitle,
          description: placeAddress,
          lat: avgLat,
          lng: avgLng,
          metaJson,
          assignedUserId,
          assignedDeviceId,
          durationMin
        })
        visitsCount++
      } else {
        let totalDistMeters = 0
        const rawPath: [number, number][] = []
        for (let i = 0; i < segPts.length; i++) {
          rawPath.push([segPts[i].lat, segPts[i].lng])
          if (i > 0) {
            totalDistMeters += distanceMeters(segPts[i - 1].lat, segPts[i - 1].lng, segPts[i].lat, segPts[i].lng)
          }
        }

        const distKm = totalDistMeters / 1000
        const hours = Math.max(0.01, (endMs - startMs) / 3600000)
        const avgSpeedKmH = distKm / hours

        const isVehicle = avgSpeedKmH >= 15 || distKm >= 1.0
        const actTitle = isVehicle ? '차량 이동' : '도보 이동'
        const actType = isVehicle ? 'IN_PASSENGER_VEHICLE' : 'WALKING'
        const desc = `이동 거리: ${distKm.toFixed(1)}km, 소요 시간: ${durationMin}분`

        const startPt = segPts[0]
        const endPt = segPts[segPts.length - 1]

        // 이동 마커가 출발 장소(visit)와 겹치지 않도록 경로 중간 지점 좌표를 대표 좌표로 사용
        const midPt = segPts.length >= 3
          ? segPts[Math.floor(segPts.length / 2)]
          : { lat: (startPt.lat + endPt.lat) / 2, lng: (startPt.lng + endPt.lng) / 2 }
        const eventId = generateEventId('owntracks', startTime, actTitle, midPt.lat, midPt.lng, deviceDiscriminator)

        const metaJson = JSON.stringify({
          activityType: actType,
          distanceMeters: Math.round(totalDistMeters),
          startTime,
          endTime,
          durationMinutes: durationMin,
          startLocation: { lat: startPt.lat, lng: startPt.lng },
          endLocation: { lat: endPt.lat, lng: endPt.lng },
          simplifiedRawPath: rawPath,
          user: {
            id: assignedUserId,
            name: userDisplayName,
            image: matchedDevice?.user_image || null,
            deviceName: matchedDevice?.device_name || assignedDeviceId,
            color: userColor
          }
        })

        const userMoved = existing != null && !['차량 이동', '도보 이동'].includes(existing.title)
        preparedEvents.push({
          type: 'activity',
          existing,
          eventId: existing?.id || eventId,
          journalDate: existing?.journal_date || journalDate,
          startTime,
          // 사용자가 위치를 옮긴 이동 기록은 이름·좌표를 그대로 둔다
          title: userMoved ? existing!.title : actTitle,
          description: userMoved ? existing!.description || '' : desc,
          lat: userMoved ? Number(existing!.lat) : midPt.lat,
          lng: userMoved ? Number(existing!.lng) : midPt.lng,
          metaJson,
          assignedUserId,
          assignedDeviceId,
          durationMin
        })
        activitiesCount++
      }
    }
  }

  // 7. 단일 DB 트랜잭션으로 이벤트 적재, 15분 이상 체류지 자동 반영, 마지막 동기화 시각 갱신 원자적 처리
  const latestTimestamp = validPoints[validPoints.length - 1]!.timestamp
  const latestKst = toKstTime(latestTimestamp)
  const latestMs = new Date(latestTimestamp).getTime()
  const prevMs = prevSyncedAt ? new Date(prevSyncedAt).getTime() : NaN
  const nextSyncedAt = !isNaN(prevMs) && !isNaN(latestMs) && prevMs > latestMs ? prevSyncedAt : latestTimestamp
  const nextSyncedKst = toKstTime(nextSyncedAt)

  let eventsCreated = 0
  let eventsUpdated = 0

  // 체류 15분 이상인 방문지를 기록 소유자(없으면 동기화 요청자) 본인 일기 본문에 자동으로 '선택 반영'
  const reflectVisit = async (tx: WaylogQueryRunner, item: PreparedEvent) => {
    const journalOwner = await resolveJournalOwner(tx, item.assignedUserId || actor.userId)
    const dayVisits = await tx.all<{ id: string, metadata_json: string | null }>(
      `SELECT id, metadata_json FROM timeline_events
       WHERE journal_date = ? AND category = 'location' AND (is_hidden IS NULL OR is_hidden = 0)
         AND (user_id = ? OR user_id IS NULL)
       ORDER BY timestamp ASC`,
      [item.journalDate, journalOwner.userId]
    )
    let nodeNumber: number | null = null
    let seq = 0
    for (const v of dayVisits) {
      let isActivity = false
      if (v.metadata_json) {
        try {
          isActivity = JSON.parse(v.metadata_json)?.kind === 'activity'
        } catch { /* ignore */ }
      }
      if (!isActivity) {
        seq++
        if (v.id === item.eventId) {
          nodeNumber = seq
          break
        }
      }
    }
    const photoRows = await tx.all<{ id: string, caption: string | null, original_name: string | null }>(
      `SELECT id, caption, original_name FROM event_photos
       WHERE event_id = ? AND (user_id = ? OR user_id IS NULL OR is_shared = 1)
       ORDER BY taken_at ASC, created_at ASC`,
      [item.eventId, journalOwner.userId]
    )
    const syncEv = {
      id: item.eventId,
      timestamp: item.startTime,
      source: 'owntracks',
      category: 'location',
      title: item.title,
      custom_title: item.existing?.custom_title,
      description: item.description,
      nodeNumber,
      photos: photoRows.map(p => ({ id: p.id, alt: p.caption || p.original_name || '' }))
    }
    const line = formatJournalEventLine(syncEv)
    const added = await updateJournalContent(
      tx,
      journalOwner,
      item.journalDate,
      content => hasEventInJournalContent(content, syncEv) ? null : appendEventLinesToJournalContent(content, line),
      { createIfMissing: true, defaultTitle: `${item.journalDate} 하루 기록` }
    )
    if (added) {
      await markEventsApplied(tx, journalOwner.userId, [{ id: item.eventId, journal_date: item.journalDate }])
    }
  }

  await db.transaction(async (tx) => {
    for (const item of preparedEvents) {
      if (item.existing) {
        await tx.run(
          'UPDATE timeline_events SET timestamp = ?, title = ?, description = ?, lat = ?, lng = ?, metadata_json = ? WHERE id = ?',
          [item.startTime, item.title, item.description, item.lat, item.lng, item.metaJson, item.eventId]
        )
        eventsUpdated++
        // 이어진 좌표로 체류가 처음 15분을 넘긴 방문
        const prevDuration = Number(JSON.parse(item.existing.metadata_json || '{}').durationMinutes) || 0
        if (item.type === 'visit' && item.durationMin >= 15 && prevDuration < 15 && !item.existing.is_hidden) {
          await reflectVisit(tx, item)
        }
        continue
      }

      await tx.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, \'\', \'\')', [item.journalDate])

      const res = await tx.run(
        `
        INSERT OR IGNORE INTO timeline_events (
          id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id, device_id
        ) VALUES (?, ?, ?, 'owntracks', 'location', ?, ?, null, ?, ?, ?, ?, ?)
      `,
        [
          item.eventId,
          item.journalDate,
          item.startTime,
          item.title,
          item.description,
          item.lat,
          item.lng,
          item.metaJson,
          item.assignedUserId,
          item.assignedDeviceId
        ]
      )

      if (res.changes > 0) {
        eventsCreated++

        if (item.type === 'visit' && item.durationMin >= 15) {
          await reflectVisit(tx, item)
        }
      }
    }

    await saveCursors(tx)
    if (shouldAdvanceCursor) {
      await saveSetting(tx, 'relay_last_synced_at', nextSyncedAt)
      await saveSetting(tx, 'relay_last_synced_kst', nextSyncedKst.displayStr)
    }
    await saveSetting(tx, 'relay_last_sync_count', String(validPoints.length))
  })

  // 새 방문 노드가 생긴 날짜의 메시지·카드내역을 노드에 연결
  if (eventsCreated + eventsUpdated > 0) {
    await tryAutoLinkNodes(db, preparedEvents.map(item => item.journalDate), 'relay')
  }

  const statsSummary = Array.from(userStats.values()).map(s => `${s.name}: ${s.count}건`).join(', ')
  const pageNote = pagesFetched > 1 ? ` (${pagesFetched}회 분할 수집${hasMore ? ', 잔여 데이터 있음' : ''})` : ''
  const scopePrefix = targetDate ? `[${targetDate}] ` : (isFullSync ? '[전체 재동기화] ' : '')

  return {
    success: true,
    totalPoints: validPoints.length,
    eventsCreated,
    eventsUpdated,
    visitsCount,
    activitiesCount,
    pagesFetched,
    hasMore,
    latestTimestamp: shouldAdvanceCursor ? nextSyncedAt : prevSyncedAt || latestTimestamp,
    latestTimestampKst: shouldAdvanceCursor ? nextSyncedKst.displayStr : latestKst.displayStr,
    userStats: Array.from(userStats.values()),
    unassignedPoints,
    message: `${scopePrefix}위치 데이터 ${validPoints.length}건 동기화 완료${pageNote} (${statsSummary || '가족'}). 체류 ${visitsCount}곳, 이동 ${activitiesCount}구간 처리 (신규 ${eventsCreated}건, 보완 ${eventsUpdated}건).${unassignedPoints > 0 ? ` 등록된 기기와 연결되지 않은 좌표 ${unassignedPoints}건은 제외했습니다.` : ''}`
  }
}

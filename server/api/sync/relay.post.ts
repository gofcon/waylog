import { requireAuthSession, normalizeRelayUrl, SECRET_MASK_PLACEHOLDER } from '../../utils/security'
import { createHash } from 'node:crypto'
import { getDb } from '../../utils/db'
import { apiError } from '../../utils/apiError'
import { readBodyWith } from '../../utils/validation'
import { relaySyncSchema } from '#shared/schemas/settings'
import { resolveRelayTarget } from '../../utils/relayTarget'
import { cleanGpsPoints, clusterGpsSegments, removeGpsSpikes, type RawLocationPoint } from '../../utils/gpsSegments'
import { extractPointIdentity, resolvePointOwner, type PointIdentity } from '../../utils/gpsDeviceMatch'
import { markEventsApplied, resolveJournalOwner, updateJournalContent } from '../../utils/journalStore'
import { reverseGeocode } from '../../utils/geocoding'
import {
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  getEventIdMarker
} from '../../utils/journalSync'
import { isValidDateStr, toKstTime } from '#shared/utils/date'
import { distanceMeters } from '#shared/utils/geo'
import { tryAutoLinkNodes } from '../../utils/nodeLinks'
import { DEFAULT_PERSONAL_COLOR, PERSONAL_COLOR_SQL } from '#shared/utils/personalColor'

// 이벤트 고유 ID 생성 (중복 적재 방지용 MD5 해시, 사용자/기기별 고유성 보장)
function generateEventId(source: string, timestamp: string, title: string, lat?: number | null, lng?: number | null, userOrDevice?: string): string {
  const raw = `${source}:${userOrDevice || ''}:${timestamp}:${title}:${lat ? lat.toFixed(4) : ''}:${lng ? lng.toFixed(4) : ''}`
  return createHash('md5').update(raw).digest('hex')
}

export default defineEventHandler(async (event) => {
  const body = await readBodyWith(event, relaySyncSchema)
  const db = await getDb()

  const session = await requireAuthSession(event)
  const activeOrgId = session?.session?.activeOrganizationId || null

  // 1. 설정값 조회 (중계기 URL, 토큰, 마지막 동기화 시각, 카카오 키)
  const rows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'relay_url\', \'relay_token\', \'relay_last_synced_at\', \'kakao_api_key\')'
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
  const initialSince = (isFullSync || targetDate)
    ? ''
    : (body.since || prevSyncedAt)
  const kakaoApiKey = (await getKakaoApiKey()) || settingsMap.kakao_api_key

  // 2. GPS 원시 좌표 수집 (직접 수신 DB owntracks_points + OCI 중계기 병합 지원)
  const PAGE_SIZE = 5000
  const MAX_PAGES = 20
  const rawLocations: RawLocationPoint[] = []
  const seenPointKeys = new Set<string>()

  // 2-A. Vercel 직접 수신(POST /api/owntracks/push)으로 저장된 자체 owntracks_points 조회
  try {
    let directSql = `
      SELECT id, source, timestamp, lat, lng, accuracy, altitude, speed, battery, device_id, raw_json, user_id, user_device_id
      FROM owntracks_points
      WHERE 1=1
    `
    const directParams: SqlArg[] = []
    if (targetDate) {
      const startUtc = new Date(`${targetDate}T00:00:00+09:00`).toISOString()
      const endUtc = new Date(`${targetDate}T23:59:59.999+09:00`).toISOString()
      directSql += ` AND timestamp >= ? AND timestamp <= ?`
      directParams.push(startUtc, endUtc)
    } else if (initialSince) {
      directSql += ` AND timestamp > ?`
      directParams.push(initialSince)
    }
    directSql += ` ORDER BY timestamp ASC LIMIT 20000`
    const directPoints = await db.all<RawLocationPoint>(directSql, directParams)
    for (const pt of directPoints) {
      const key = `${pt.timestamp}|${pt.device_id || ''}|${pt.lat}|${pt.lng}`
      if (!seenPointKeys.has(key)) {
        seenPointKeys.add(key)
        rawLocations.push(pt)
      }
    }
  } catch (err: unknown) {
    console.warn('[GPS Sync] 자체 owntracks_points 조회 실패:', getErrorMessage(err))
  }

  let cursorSince = initialSince
  let pagesFetched = 0
  let hasMore = false

  if (!relayUrl && rawLocations.length === 0) {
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

  for (const pt of validPoints) {
    const identity = extractPointIdentity(pt)
    const owner = resolvePointOwner(pt, identity, registeredDevices)
    if (!owner) {
      unassignedPoints++
      continue
    }
    const groupKey = owner.device ? `device:${owner.device.id}` : `user:${owner.userId}:${identity.deviceId || identity.trackerId || 'default'}`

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

  // 6. 세그먼트 생성 및 역지오코딩 사전 준비 (트랜잭션 외부에서 비동기 API 호출 완료)

  interface PreparedEvent {
    type: 'visit' | 'activity'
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

  for (const [, group] of groupedPoints.entries()) {
    const rawPts = group.points
    if (rawPts.length === 0) continue

    // 단일 포인트 GPS 튐(A -> 먼 곳 B -> 다시 A 복귀) 노이즈 제거
    const pts = removeGpsSpikes(rawPts)

    const matchedDevice = group.matchedDevice
    const assignedUserId: string | null = group.userId
    const assignedDeviceId = matchedDevice?.device_id || group.identity.deviceId || null
    const userDisplayName = matchedDevice?.user_name || matchedDevice?.device_name || group.identity.username || '가족'
    const userColor = matchedDevice?.color || DEFAULT_PERSONAL_COLOR

    // 방문/이동 세그먼트 분할
    const segments = clusterGpsSegments(pts)

    // 각 세그먼트 페이로드 준비 및 역지오코딩
    for (const seg of segments) {
      const segPts = seg.points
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

      if (seg.type === 'visit') {
        const avgLat = segPts.reduce((sum, p) => sum + p.lat, 0) / segPts.length
        const avgLng = segPts.reduce((sum, p) => sum + p.lng, 0) / segPts.length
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
        const displacementMeters = distanceMeters(startPt.lat, startPt.lng, endPt.lat, endPt.lng)

        // 실내 GPS 드리프트로 제자리 왕복(출발~도착 100m 미만 & 소수 포인트)한 유령 이동 세그먼트는 제외
        if (displacementMeters < 100 && segPts.length <= 5) {
          continue
        }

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

        preparedEvents.push({
          type: 'activity',
          eventId,
          journalDate,
          startTime,
          title: actTitle,
          description: desc,
          lat: midPt.lat,
          lng: midPt.lng,
          metaJson,
          assignedUserId,
          assignedDeviceId,
          durationMin
        })
        activitiesCount++
      }

      const statKey = userDisplayName
      const cur = userStats.get(statKey) || { name: userDisplayName, count: 0 }
      cur.count += segPts.length
      userStats.set(statKey, cur)
    }
  }

  // 7. 단일 DB 트랜잭션으로 이벤트 적재, 15분 이상 체류지 자동 반영, 마지막 동기화 시각 갱신 원자적 처리
  const latestTimestamp = validPoints[validPoints.length - 1]!.timestamp
  const latestKst = toKstTime(latestTimestamp)
  const latestMs = new Date(latestTimestamp).getTime()
  const prevMs = prevSyncedAt ? new Date(prevSyncedAt).getTime() : NaN
  const shouldAdvanceCursor = !targetDate || isNaN(prevMs) || (!isNaN(latestMs) && latestMs > prevMs)
  const nextSyncedAt = !isNaN(prevMs) && !isNaN(latestMs) && prevMs > latestMs ? prevSyncedAt : latestTimestamp
  const nextSyncedKst = toKstTime(nextSyncedAt)

  let eventsCreated = 0

  await db.transaction(async (tx) => {
    for (const item of preparedEvents) {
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

        // 머무르는 시간이 15분 이상인 방문지는 일기 본문에 자동으로 '선택 반영'
        if (item.type === 'visit' && item.durationMin >= 15) {
          // 기록 소유자(없으면 동기화 요청자) 본인 일기에 반영
          const journalOwner = await resolveJournalOwner(tx, item.assignedUserId || session.user.id)
          const line = formatJournalEventLine({
            id: item.eventId,
            timestamp: item.startTime,
            source: 'owntracks',
            category: 'location',
            title: item.title,
            description: item.description
          })
          const added = await updateJournalContent(
            tx,
            journalOwner,
            item.journalDate,
            content => content.includes(getEventIdMarker(item.eventId)) || content.includes(item.eventId)
              ? null
              : appendEventLinesToJournalContent(content, line),
            { createIfMissing: true, defaultTitle: `${item.journalDate} 하루 기록` }
          )
          if (added) {
            await markEventsApplied(tx, journalOwner.userId, [{ id: item.eventId, journal_date: item.journalDate }])
          }
        }
      }
    }

    if (shouldAdvanceCursor) {
      await tx.run(
        `INSERT INTO settings (key, value) VALUES ('relay_last_synced_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [nextSyncedAt]
      )
      await tx.run(
        `INSERT INTO settings (key, value) VALUES ('relay_last_synced_kst', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [nextSyncedKst.displayStr]
      )
    }
    await tx.run(
      `INSERT INTO settings (key, value) VALUES ('relay_last_sync_count', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [String(validPoints.length)]
    )
  })

  // 새 방문 노드가 생긴 날짜의 메시지·카드내역을 노드에 연결
  if (eventsCreated > 0) {
    await tryAutoLinkNodes(db, preparedEvents.map(item => item.journalDate), 'relay')
  }

  const statsSummary = Array.from(userStats.values()).map(s => `${s.name}: ${s.count}건`).join(', ')
  const pageNote = pagesFetched > 1 ? ` (${pagesFetched}회 분할 수집${hasMore ? ', 잔여 데이터 있음' : ''})` : ''
  const scopePrefix = targetDate ? `[${targetDate}] ` : (isFullSync ? '[전체 재동기화] ' : '')

  return {
    success: true,
    totalPoints: validPoints.length,
    eventsCreated,
    visitsCount,
    activitiesCount,
    pagesFetched,
    hasMore,
    latestTimestamp: shouldAdvanceCursor ? nextSyncedAt : prevSyncedAt || latestTimestamp,
    latestTimestampKst: shouldAdvanceCursor ? nextSyncedKst.displayStr : latestKst.displayStr,
    userStats: Array.from(userStats.values()),
    unassignedPoints,
    message: `${scopePrefix}위치 데이터 ${validPoints.length}건 동기화 완료${pageNote} (${statsSummary || '가족'}). 체류 ${visitsCount}곳, 이동 ${activitiesCount}구간 처리 (신규 ${eventsCreated}건).${unassignedPoints > 0 ? ` 등록된 기기와 연결되지 않은 좌표 ${unassignedPoints}건은 제외했습니다.` : ''}`
  }
})

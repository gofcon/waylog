import { createHash } from 'node:crypto'
import { getDb, type WaylogQueryRunner } from './db'
import { cleanGpsPoints, clusterGpsSegments, removeGpsSpikes, toRawPoint, type GpsPointRow, type RawLocationPoint } from './gpsSegments'
import {
  parseStoredGpsEvent,
  planGpsEventChanges,
  pointMs,
  segmentCenter,
  type StoredGpsEvent,
  type StoredGpsEventRow
} from './gpsReconcile'
import { markEventsApplied, updateJournalContent } from './journalStore'
import { reverseGeocode } from './geocoding'
import {
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  hasEventInJournalContent
} from './journalSync'
import { kstToMs, toKstIso, toKstTime } from '#shared/utils/date'
import { distanceMeters } from '#shared/utils/geo'
import { tryAutoLinkNodes } from './nodeLinks'

// 이벤트 고유 ID 생성 (중복 적재 방지용 MD5 해시, 사용자/기기별 고유성 보장)
function generateEventId(source: string, timestamp: string, title: string, lat?: number | null, lng?: number | null, userOrDevice?: string): string {
  const raw = `${source}:${userOrDevice || ''}:${timestamp}:${title}:${lat ? lat.toFixed(4) : ''}:${lng ? lng.toFixed(4) : ''}`
  return createHash('md5').update(raw).digest('hex')
}

const POINT_LIMIT = 20000
const POINT_COLUMNS = 'id, source, timestamp, lat, lng, accuracy, altitude, speed, battery, device_id, raw_json, user_id'

const pointKey = (pt: Pick<RawLocationPoint, 'timestamp' | 'user_id' | 'device_id' | 'lat' | 'lng'>) =>
  `${pt.user_id || ''}|${pt.timestamp}|${pt.device_id || ''}|${pt.lat}|${pt.lng}`

const CURSOR_KEY = 'gps_last_point_id'
/** 예전 이름. 새 이름으로 한 번 저장되기 전까지만 읽음 */
const OLD_CURSOR_KEY = 'owntracks_last_point_id'

/** 저장소에서 읽어 둔 좌표(gps_points)를 방문·이동 기록으로 변환. date 를 주면 그날 좌표를 모두 다시 봄 */
export async function syncGpsPoints(options: { date?: string } = {}) {
  const db = await getDb()
  const targetDate = options.date || ''

  // 1. 어디까지 처리했는지 확인. DB 에 들어온 순서(id)로 이어 받아, 늦게 도착한 과거 좌표도 빠지지 않음
  const cursorRow = await db.get<{ value: string }>(
    'SELECT value FROM settings WHERE key IN (?, ?) ORDER BY key = ? DESC LIMIT 1',
    [CURSOR_KEY, OLD_CURSOR_KEY, CURSOR_KEY]
  )
  const prevPointId = targetDate ? 0 : Number(cursorRow?.value) || 0
  const kakaoApiKey = await getKakaoApiKey()

  // 2. 새 좌표 조회
  const maxIdRow = await db.get<{ id: number | null }>('SELECT MAX(id) AS id FROM gps_points')
  let cursorId = Number(maxIdRow?.id) || 0
  let hasMore = false

  let filter = 'id <= ? AND id > ?'
  const params: SqlArg[] = [cursorId, prevPointId]
  if (targetDate) {
    filter += ' AND timestamp >= ? AND timestamp <= ?'
    params.push(
      Date.parse(`${targetDate}T00:00:00+09:00`),
      Date.parse(`${targetDate}T23:59:59.999+09:00`)
    )
  }
  const newRows = (await db.all<GpsPointRow>(
    `SELECT ${POINT_COLUMNS} FROM gps_points WHERE ${filter} ORDER BY id ASC LIMIT ${POINT_LIMIT}`,
    params
  )).map(toRawPoint)
  if (newRows.length === POINT_LIMIT) {
    cursorId = newRows[newRows.length - 1]!.id
    hasMore = true
  }

  // 움직임이 없으면 같은 좌표가 되풀이되므로, 이미 처리한 좌표의 반복은 새 좌표로 보지 않음
  const seenPointKeys = new Set<string>()
  if (prevPointId && newRows.length > 0) {
    const times = newRows.map(p => Date.parse(p.timestamp)).sort((a, b) => a - b)
    const processed = (await db.all<GpsPointRow>(
      'SELECT timestamp, device_id, lat, lng, user_id FROM gps_points WHERE id <= ? AND timestamp >= ? AND timestamp <= ?',
      [prevPointId, times[0], times[times.length - 1]]
    )).map(toRawPoint)
    for (const pt of processed) seenPointKeys.add(pointKey(pt))
  }
  const rawLocations: RawLocationPoint[] = []
  for (const pt of newRows) {
    const key = pointKey(pt)
    if (seenPointKeys.has(key)) continue
    seenPointKeys.add(key)
    rawLocations.push(pt)
  }

  // 날짜를 지정한 동기화는 다른 좌표를 건너뛰게 할 수 있으므로 커서를 옮기지 않음
  const saveCursor = async (runner: WaylogQueryRunner) => {
    if (targetDate || cursorId <= 0) return
    await runner.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [CURSOR_KEY, String(cursorId)]
    )
  }

  // 3. 유효성 검증, 저정확도 GPS 노이즈(>200m) 제거 및 시간순 정렬
  const validPoints = cleanGpsPoints(rawLocations)

  if (validPoints.length === 0) {
    await saveCursor(db)
    return { totalPoints: 0, eventsCreated: 0, eventsUpdated: 0, hasMore: false }
  }

  // 4. 좌표 주인의 이름·사진·색
  const ownerIds = [...new Set(validPoints.map(p => p.user_id).filter((v): v is string => Boolean(v)))]
  const owners = new Map((await db.all<{ id: string, name: string | null, image: string | null, color: string | null }>(
    `SELECT id, name, image, color FROM user WHERE id IN (${ownerIds.map(() => '?').join(', ') || 'NULL'})`,
    ownerIds
  )).map(u => [u.id, u]))

  // 5. 사용자·기기별로 나눔 (서로 다른 사람이나 휴대폰의 경로가 엉키지 않게)
  const groupedPoints = new Map<string, { userId: string, deviceId: string, points: RawLocationPoint[] }>()
  const groupKeyOf = (pt: RawLocationPoint) => `${pt.user_id}|${pt.device_id || ''}`
  for (const pt of validPoints) {
    if (!pt.user_id) continue
    const key = groupKeyOf(pt)
    const group = groupedPoints.get(key)
    if (group) group.points.push(pt)
    else groupedPoints.set(key, { userId: pt.user_id, deviceId: pt.device_id || '', points: [pt] })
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

  /**
   * 새 좌표 앞뒤의 저장된 기록과 좌표를 불러온다
   * - 시작: 가장 이른 새 좌표 직전의 방문 (그 방문부터 다시 계산해야 이어지는 이동·체류가 맞음)
   * - 끝: 가장 늦은 새 좌표 다음 방문까지 (그 뒤 기록은 영향 없음), 없으면 최신까지
   */
  const loadGroupContext = async (groupKey: string, userId: string, deviceId: string, newPoints: RawLocationPoint[]) => {
    const minNewMs = pointMs(newPoints[0]!)
    const maxNewMs = pointMs(newPoints[newPoints.length - 1]!)
    // 같은 사용자의 다른 휴대폰 기록은 제외
    const isSameDevice = (row: StoredEventRow) => !row.device_id || row.device_id === deviceId
    const toStored = (rows: StoredEventRow[]) => rows.filter(isSameDevice)
      .map(row => ({ row, stored: parseStoredGpsEvent(row) }))
      .filter((e): e is { row: StoredEventRow, stored: StoredGpsEvent } => e.stored !== null)

    const before = toStored(await db.all<StoredEventRow>(
      `SELECT ${STORED_EVENT_COLUMNS} FROM timeline_events
       WHERE source = 'gps_tracker' AND user_id = ? AND timestamp <= ?
       ORDER BY timestamp DESC LIMIT 50`,
      [userId, toKstIso(minNewMs)]
    ))
    const startMs = before.find(e => e.stored.type === 'visit' && e.stored.startMs <= minNewMs)?.stored.startMs ?? minNewMs

    const after = toStored(await db.all<StoredEventRow>(
      `SELECT ${STORED_EVENT_COLUMNS} FROM timeline_events
       WHERE source = 'gps_tracker' AND user_id = ? AND timestamp >= ?
       ORDER BY timestamp ASC`,
      [userId, toKstIso(Math.min(startMs, minNewMs))]
    ))
    const endMs = after.find(e => e.stored.type === 'visit' && e.stored.startMs > maxNewMs)?.stored.endMs ?? Infinity
    const events = after.filter(e => e.stored.startMs <= endMs)

    const contextPoints = (await db.all<GpsPointRow>(
      `SELECT ${POINT_COLUMNS} FROM gps_points
       WHERE id <= ? AND timestamp >= ? ${Number.isFinite(endMs) ? 'AND timestamp <= ?' : ''}`,
      [cursorId, startMs, ...(Number.isFinite(endMs) ? [endMs + 999] : [])]
    )).map(toRawPoint)
    const newKeys = new Set(newPoints.map(pointKey))
    const merged = new Map(newPoints.map(p => [pointKey(p), p]))
    for (const pt of contextPoints) {
      const key = pointKey(pt)
      if (!merged.has(key) && groupKeyOf(pt) === groupKey) merged.set(key, pt)
    }
    return {
      events,
      points: cleanGpsPoints([...merged.values()]),
      isNew: (pt: RawLocationPoint) => newKeys.has(pointKey(pt))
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
    placeUid?: string | null
    assignedUserId: string
    assignedDeviceId: string | null
    durationMin: number
  }

  const preparedEvents: PreparedEvent[] = []

  for (const [groupKey, group] of groupedPoints.entries()) {
    const rawPts = group.points
    if (rawPts.length === 0) continue

    const owner = owners.get(group.userId)
    const assignedUserId = group.userId
    const assignedDeviceId = group.deviceId || null
    const eventUser = {
      id: assignedUserId,
      name: owner?.name || '',
      image: owner?.image || null,
      deviceName: assignedDeviceId,
      color: resolvePersonalColor([owner?.color])
    }

    // 새 좌표 직전의 방문부터 다시 계산: GPS 튐(A -> 먼 곳 B -> 다시 A 복귀) 제거 후 방문/이동 분할
    const context = await loadGroupContext(groupKey, group.userId, group.deviceId, rawPts)
    const pts = removeGpsSpikes(context.points)
    const segments = clusterGpsSegments(pts).filter((seg) => {
      // 실내 GPS 드리프트로 제자리 왕복(출발~도착 100m 미만 & 소수 포인트)한 유령 이동 세그먼트는 제외
      const first = seg.points[0]!
      const last = seg.points[seg.points.length - 1]!
      return seg.type === 'visit' || seg.points.length > 5 || distanceMeters(first.lat, first.lng, last.lat, last.lng) >= 100
    })

    const changes = planGpsEventChanges(segments, context.events.map(e => e.stored), context.points, context.isNew)
    const storedRows = new Map(context.events.map(e => [e.row.id, e.row]))

    // 바뀐 방문·이동만 페이로드 준비 (역지오코딩은 새 방문만)
    for (const change of changes) {
      const existing = change.kind === 'insert' ? undefined : storedRows.get(change.id)

      if (change.kind === 'visit-time') {
        if (!existing) continue
        const meta = JSON.parse(existing.metadata_json || '{}')
        const startTime = toKstIso(change.startMs)
        const durationMin = Math.max(1, Math.round((change.endMs - change.startMs) / 60000))
        preparedEvents.push({
          type: 'visit',
          existing,
          eventId: existing.id,
          journalDate: existing.journal_date,
          // 사용자가 고친 시각은 그대로
          startTime: kstToMs(String(meta.startTime || existing.timestamp)) === change.startMs ? existing.timestamp : startTime,
          title: existing.title,
          description: existing.description || '',
          lat: Number(existing.lat),
          lng: Number(existing.lng),
          metaJson: JSON.stringify({
            ...meta,
            startTime,
            endTime: toKstIso(change.endMs),
            durationMinutes: durationMin,
            pointCount: change.pointCount
          }),
          assignedUserId,
          assignedDeviceId,
          durationMin
        })
        continue
      }

      const segType = change.kind === 'insert' ? change.segment.type : 'activity'
      const segPts = change.kind === 'insert' ? change.segment.points : change.points
      if (segPts.length === 0) continue

      const startKst = toKstTime(segPts[0].timestamp)
      const endKst = toKstTime(segPts[segPts.length - 1].timestamp)
      const startTime = `${startKst.localIso}+09:00`
      const endTime = `${endKst.localIso}+09:00`
      const startMs = new Date(segPts[0].timestamp).getTime()
      const endMs = new Date(segPts[segPts.length - 1].timestamp).getTime()
      const durationMin = Math.max(1, Math.round((endMs - startMs) / 60000))
      const journalDate = startKst.dateStr

      const deviceDiscriminator = assignedDeviceId || 'dev'

      if (segType === 'visit') {
        const { lat: avgLat, lng: avgLng } = segmentCenter(segPts)
        const battPts = segPts.filter(p => p.battery != null)
        const avgBatt = battPts.length > 0
          ? Math.round(battPts.reduce((sum, p) => sum + (p.battery || 0), 0) / battPts.length)
          : null

        let placeTitle = '방문 장소'
        let placeAddress = ''
        let placeUid: string | null = null
        try {
          const geo = await reverseGeocode(avgLat, avgLng, kakaoApiKey, assignedUserId)
          if (geo && geo.title) {
            placeTitle = geo.title
            placeAddress = geo.address
            placeUid = geo.placeUid || null
          }
        } catch (err: unknown) {
          console.warn('역지오코딩 실패:', getErrorMessage(err))
        }

        const eventId = generateEventId('gps_tracker', startTime, placeTitle, avgLat, avgLng, deviceDiscriminator)
        const metaJson = JSON.stringify({
          placeId: null,
          semanticType: 'VISIT',
          startTime,
          endTime,
          durationMinutes: durationMin,
          pointCount: segPts.length,
          battery: avgBatt,
          rawLocation: { lat: avgLat, lng: avgLng },
          user: eventUser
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
          placeUid,
          assignedUserId,
          assignedDeviceId,
          durationMin
        })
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
        const eventId = generateEventId('gps_tracker', startTime, actTitle, midPt.lat, midPt.lng, deviceDiscriminator)

        const metaJson = JSON.stringify({
          activityType: actType,
          distanceMeters: Math.round(totalDistMeters),
          startTime,
          endTime,
          durationMinutes: durationMin,
          startLocation: { lat: startPt.lat, lng: startPt.lng },
          endLocation: { lat: endPt.lat, lng: endPt.lng },
          simplifiedRawPath: rawPath,
          user: eventUser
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
      }
    }
  }

  // 7. 이벤트 적재, 15분 이상 체류지 일기 반영, 커서 갱신을 한 트랜잭션으로
  let eventsCreated = 0
  let eventsUpdated = 0

  // 체류 15분 이상인 방문지를 기록 소유자(없으면 동기화 요청자) 본인 일기 본문에 자동으로 '선택 반영'
  const reflectVisit = async (tx: WaylogQueryRunner, item: PreparedEvent) => {
    const dayVisits = await tx.all<{ id: string, metadata_json: string | null }>(
      `SELECT id, metadata_json FROM timeline_events
       WHERE journal_date = ? AND category = 'location' AND (is_hidden IS NULL OR is_hidden = 0)
         AND (user_id = ? OR user_id IS NULL)
       ORDER BY timestamp ASC`,
      [item.journalDate, item.assignedUserId]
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
      [item.eventId, item.assignedUserId]
    )
    const syncEv = {
      id: item.eventId,
      timestamp: item.startTime,
      source: 'gps_tracker',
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
      item.assignedUserId,
      item.journalDate,
      content => hasEventInJournalContent(content, syncEv) ? null : appendEventLinesToJournalContent(content, line),
      { createIfMissing: true, defaultTitle: `${item.journalDate} 하루 기록` }
    )
    if (added) {
      await markEventsApplied(tx, item.assignedUserId, [{ id: item.eventId, journal_date: item.journalDate }])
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

      const res = await tx.run(
        `
        INSERT OR IGNORE INTO timeline_events (
          id, journal_date, timestamp, source, category, title, description, lat, lng, metadata_json, user_id, device_id, place_uid, place_link
        ) VALUES (?, ?, ?, 'gps_tracker', 'location', ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          item.assignedDeviceId,
          item.placeUid || null,
          item.placeUid ? 'auto' : null
        ]
      )

      if (res.changes > 0) {
        eventsCreated++

        if (item.type === 'visit' && item.durationMin >= 15) {
          await reflectVisit(tx, item)
        }
      }
    }

    await saveCursor(tx)
  })

  // 새 방문 노드가 생긴 날짜의 메시지·카드내역을 노드에 연결
  if (eventsCreated + eventsUpdated > 0) {
    await tryAutoLinkNodes(db, preparedEvents.map(item => item.journalDate), 'gps')
  }

  return { totalPoints: validPoints.length, eventsCreated, eventsUpdated, hasMore }
}

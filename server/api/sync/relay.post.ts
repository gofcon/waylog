import { createHash } from 'node:crypto';
import { getDb } from '../../utils/db';
import { reverseGeocode } from '../../utils/geocoding';
import { auth } from '../../utils/auth';
import { normalizeRelayUrl, SECRET_MASK_PLACEHOLDER } from '../../utils/security';

interface RawLocationPoint {
  id: number;
  source: string;
  timestamp: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  altitude?: number | null;
  speed?: number | null;
  battery?: number | null;
  device_id?: string | null;
  raw_json?: string | null;
}

// 두 좌표 간의 거리 (Haversine 공식, 단위: 미터)
function getDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// 이벤트 고유 ID 생성 (중복 적재 방지용 MD5 해시, 사용자/기기별 고유성 보장)
function generateEventId(source: string, timestamp: string, title: string, lat?: number | null, lng?: number | null, userOrDevice?: string): string {
  const raw = `${source}:${userOrDevice || ''}:${timestamp}:${title}:${lat ? lat.toFixed(4) : ''}:${lng ? lng.toFixed(4) : ''}`;
  return createHash('md5').update(raw).digest('hex');
}

// UTC ISO 문자열을 한국 표준시(KST, Asia/Seoul, UTC+9) ISO 포맷 및 날짜로 변환
function toKstTime(isoStr: string): { localIso: string; dateStr: string; displayStr: string } {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) {
    const raw = isoStr.replace('Z', '').split('.')[0];
    return { localIso: raw, dateStr: raw.split('T')[0], displayStr: raw.replace('T', ' ') };
  }
  // KST = UTC + 9시간
  const kstMs = d.getTime() + 9 * 60 * 60 * 1000;
  const kstDate = new Date(kstMs);

  const yyyy = kstDate.getUTCFullYear();
  const mm = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kstDate.getUTCDate()).padStart(2, '0');
  const hh = String(kstDate.getUTCHours()).padStart(2, '0');
  const min = String(kstDate.getUTCMinutes()).padStart(2, '0');
  const ss = String(kstDate.getUTCSeconds()).padStart(2, '0');

  const dateStr = `${yyyy}-${mm}-${dd}`;
  const localIso = `${dateStr}T${hh}:${min}:${ss}`;
  const displayStr = `${dateStr} ${hh}:${min}:${ss}`;

  return { localIso, dateStr, displayStr };
}

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {};
  const db = getDb();

  let session: any = null;
  try {
    session = await auth.api.getSession({ headers: event.headers });
  } catch {
    session = null;
  }
  const activeOrgId = session?.session?.activeOrganizationId || null;
  const currentUserId = session?.user?.id || null;

  // 1. 설정값 조회 (중계기 URL, 토큰, 마지막 동기화 시각, 카카오 키)
  const rows = db.prepare("SELECT key, value FROM settings WHERE key IN ('relay_url', 'relay_token', 'relay_last_synced_at', 'kakao_api_key')").all() as { key: string; value: string }[];
  const settingsMap: Record<string, string> = {};
  for (const r of rows) settingsMap[r.key] = r.value;

  const rawRelayUrl = body.url || settingsMap.relay_url || process.env.RELAY_URL || '';
  const relayUrl = rawRelayUrl ? normalizeRelayUrl(rawRelayUrl) : '';
  const rawBodyToken = body.token && body.token !== SECRET_MASK_PLACEHOLDER ? String(body.token).trim() : '';
  const relayToken = rawBodyToken || settingsMap.relay_token || process.env.RELAY_TOKEN || '';

  if (!relayUrl) {
    throw createError({
      statusCode: 400,
      statusMessage: 'OCI 중계기 서버 주소(RELAY_URL)가 설정되지 않았습니다. 환경 설정 또는 .env에서 입력해주세요.'
    });
  }
  const lastSyncedAt = body.fullSync ? '' : (settingsMap.relay_last_synced_at || '');
  const kakaoApiKey = getKakaoApiKey() || settingsMap.kakao_api_key;

  // 2. OCI 중계 서버에서 새 좌표 데이터 가져오기
  const queryParams = new URLSearchParams({
    token: relayToken,
    limit: '5000'
  });
  if (lastSyncedAt) {
    queryParams.set('since', lastSyncedAt);
  }
  if (body.date) {
    queryParams.set('date', body.date);
  }

  let locationResponse: any;
  try {
    locationResponse = await $fetch<any>(`${relayUrl}/api/locations?${queryParams.toString()}`, {
      timeout: 10000,
      headers: {
        'Authorization': `Bearer ${relayToken}`,
        'X-Limit-Token': relayToken
      }
    });
  } catch (err: any) {
    throw createError({
      statusCode: 502,
      statusMessage: `OCI 중계기 서버 통신 실패: ${err.message || '서버 응답 없음'}`
    });
  }

  const rawLocations: RawLocationPoint[] = locationResponse.locations || [];
  if (rawLocations.length === 0) {
    return {
      success: true,
      count: 0,
      message: '새로 가져올 위치 데이터가 없습니다. (이미 최신 상태)'
    };
  }

  // 3. 유효성 검증 및 시간순 정렬
  const validPoints = rawLocations.filter(p => typeof p.lat === 'number' && typeof p.lng === 'number' && !isNaN(p.lat) && !isNaN(p.lng) && p.lat !== 0 && p.lng !== 0);
  validPoints.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  if (validPoints.length === 0) {
    return {
      success: true,
      count: 0,
      message: '유효한 GPS 좌표가 없습니다.'
    };
  }

  // 4. 등록된 가족 기기 목록 조회 (활성 조직의 기기 우선 매칭)
  const registeredDevices = db.prepare(`
    SELECT 
      d.id,
      d.user_id,
      d.organization_id,
      d.owntracks_username,
      d.device_id,
      d.tracker_id,
      d.device_name,
      d.color,
      u.name as user_name,
      u.image as user_image
    FROM user_devices d
    LEFT JOIN user u ON d.user_id = u.id
    ORDER BY 
      CASE WHEN ? IS NOT NULL AND d.organization_id = ? THEN 0 ELSE 1 END,
      d.created_at DESC
  `).all(activeOrgId, activeOrgId) as any[];

  function extractPointIdentity(pt: RawLocationPoint): {
    username: string;
    deviceId: string;
    trackerId: string;
  } {
    let username = '';
    let deviceId = pt.device_id || '';
    let trackerId = '';

    if (pt.raw_json) {
      try {
        const parsed = typeof pt.raw_json === 'string' ? JSON.parse(pt.raw_json) : pt.raw_json;
        if (parsed.tid) trackerId = String(parsed.tid).trim();
        if (parsed.topic) {
          const parts = String(parsed.topic).split('/');
          if (parts.length >= 2) username = parts[1];
          if (parts.length >= 3) deviceId = parts[2];
        }
        if (parsed.username && !username) username = String(parsed.username);
        if (parsed.device && !deviceId) deviceId = String(parsed.device);
      } catch {
        // ignore
      }
    }

    return { username, deviceId, trackerId };
  }

  function findMatchingDevice(identity: { username: string; deviceId: string; trackerId: string }, devices: any[]): any | null {
    const uName = identity.username.toLowerCase();
    const dId = identity.deviceId.toLowerCase();
    const tid = identity.trackerId.toLowerCase();

    // 1. Username + Device ID 일치 (최우선)
    if (uName && dId) {
      const match = devices.find(d => 
        (d.owntracks_username && d.owntracks_username.toLowerCase() === uName) && 
        (d.device_id && d.device_id.toLowerCase() === dId)
      );
      if (match) return match;
    }

    // 2. Username 단독 일치
    if (uName) {
      const match = devices.find(d => d.owntracks_username && d.owntracks_username.toLowerCase() === uName);
      if (match) return match;
    }

    // 3. Device ID 단독 일치
    if (dId) {
      const match = devices.find(d => d.device_id && d.device_id.toLowerCase() === dId);
      if (match) return match;
    }

    // 4. Tracker ID (TID) 일치
    if (tid) {
      const match = devices.find(d => d.tracker_id && d.tracker_id.toLowerCase() === tid);
      if (match) return match;
    }

    return null;
  }

  // 5. 기기/사용자별 포인트 그룹화 (서로 다른 가족 구성원의 경로가 엉키지 않도록 분리 클러스터링)
  const groupedPoints = new Map<string, {
    matchedDevice: any | null;
    identity: { username: string; deviceId: string; trackerId: string };
    points: RawLocationPoint[];
  }>();

  for (const pt of validPoints) {
    const identity = extractPointIdentity(pt);
    const matchedDevice = findMatchingDevice(identity, registeredDevices);
    const groupKey = matchedDevice ? `device:${matchedDevice.id}` : `raw:${identity.username || identity.deviceId || identity.trackerId || 'default'}`;

    if (!groupedPoints.has(groupKey)) {
      groupedPoints.set(groupKey, {
        matchedDevice,
        identity,
        points: []
      });
    }
    groupedPoints.get(groupKey)!.points.push(pt);
  }

  // 6. 세그먼트를 DB timeline_events 형식으로 변환 및 역지오코딩
  const insertEvent = db.prepare(`
    INSERT OR IGNORE INTO timeline_events (
      id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id, device_id
    ) VALUES (?, ?, ?, 'owntracks', 'location', ?, ?, null, ?, ?, ?, ?, ?)
  `);

  const insertJournal = db.prepare(`
    INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, '', '')
  `);

  interface Segment {
    type: 'visit' | 'activity';
    points: RawLocationPoint[];
  }

  let visitsCount = 0;
  let activitiesCount = 0;
  let eventsCreated = 0;
  const userStats = new Map<string, { name: string; count: number }>();

  for (const [groupKey, group] of groupedPoints.entries()) {
    const pts = group.points;
    if (pts.length === 0) continue;

    const matchedDevice = group.matchedDevice;
    const assignedUserId = matchedDevice?.user_id || currentUserId || null;
    const assignedDeviceId = matchedDevice?.device_id || group.identity.deviceId || null;
    const userDisplayName = matchedDevice?.user_name || matchedDevice?.device_name || group.identity.username || '가족';
    const userColor = matchedDevice?.color || '#4f46e5';

    // 클러스터링
    const segments: Segment[] = [];
    let currentSegment: Segment = { type: 'visit', points: [pts[0]] };

    for (let i = 1; i < pts.length; i++) {
      const pt = pts[i];
      const prevPt = currentSegment.points[currentSegment.points.length - 1];
      const anchorPt = currentSegment.points[0];

      const distFromAnchor = getDistanceMeters(anchorPt.lat, anchorPt.lng, pt.lat, pt.lng);
      const distFromPrev = getDistanceMeters(prevPt.lat, prevPt.lng, pt.lat, pt.lng);

      if (currentSegment.type === 'visit') {
        if (distFromAnchor <= 100) {
          currentSegment.points.push(pt);
        } else {
          segments.push(currentSegment);
          currentSegment = { type: 'activity', points: [prevPt, pt] };
        }
      } else {
        if (distFromPrev <= 50) {
          segments.push(currentSegment);
          currentSegment = { type: 'visit', points: [pt] };
        } else {
          currentSegment.points.push(pt);
        }
      }
    }
    if (currentSegment.points.length > 0) {
      segments.push(currentSegment);
    }

    // 각 세그먼트 DB 적재
    for (const seg of segments) {
      const segPts = seg.points;
      if (segPts.length === 0) continue;

      const startKst = toKstTime(segPts[0].timestamp);
      const endKst = toKstTime(segPts[segPts.length - 1].timestamp);
      const startTime = startKst.localIso;
      const endTime = endKst.localIso;
      const startMs = new Date(segPts[0].timestamp).getTime();
      const endMs = new Date(segPts[segPts.length - 1].timestamp).getTime();
      const durationMin = Math.max(1, Math.round((endMs - startMs) / 60000));
      const journalDate = startKst.dateStr;

      insertJournal.run(journalDate);

      const deviceDiscriminator = matchedDevice ? matchedDevice.id : (assignedDeviceId || 'dev');

      if (seg.type === 'visit') {
        const avgLat = segPts.reduce((sum, p) => sum + p.lat, 0) / segPts.length;
        const avgLng = segPts.reduce((sum, p) => sum + p.lng, 0) / segPts.length;
        const avgBatt = segPts.filter(p => p.battery != null).length > 0
          ? Math.round(segPts.reduce((sum, p) => sum + (p.battery || 0), 0) / segPts.length)
          : null;

        let placeTitle = '방문 장소';
        let placeAddress = '';
        try {
          const geo = await reverseGeocode(avgLat, avgLng, kakaoApiKey);
          if (geo && geo.title) {
            placeTitle = geo.title;
            placeAddress = geo.address;
          }
        } catch (err: any) {
          console.warn('역지오코딩 실패:', err.message);
        }

        const eventId = generateEventId('owntracks', startTime, placeTitle, avgLat, avgLng, deviceDiscriminator);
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
        });

        const res = insertEvent.run(
          eventId,
          journalDate,
          startTime,
          placeTitle,
          placeAddress,
          avgLat,
          avgLng,
          metaJson,
          assignedUserId,
          assignedDeviceId
        );

        if (res.changes > 0) {
          eventsCreated++;
          // 머무르는 시간이 15분 이상인 방문지는 일기 본문에 자동으로 '선택 반영'
          if (durationMin >= 15) {
            try {
              const currentJournal = db.prepare('SELECT content, title FROM journals WHERE date = ?').get(journalDate) as any;
              let jContent = currentJournal?.content || '';
              const jTitle = currentJournal?.title || `${journalDate} 하루 기록`;

              if (!jContent.includes(eventId)) {
                const time = startTime.includes('T') ? startTime.split('T')[1].substring(0, 5) : '';
                const timeBadge = time ? `**[${time}]** ` : '';
                const line = `- ${timeBadge}📍 **${placeTitle}**${placeAddress ? ` (${placeAddress})` : ''} <!-- id:${eventId} -->\n`;

                if (!jContent.includes('### 📌 활동 기록에서 반영된 항목')) {
                  jContent = jContent.trimEnd() + '\n\n### 📌 활동 기록에서 반영된 항목\n' + line;
                } else {
                  jContent = jContent.trimEnd() + '\n' + line;
                }

                db.prepare(`
                  INSERT INTO journals (date, title, content, updated_at)
                  VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                  ON CONFLICT(date) DO UPDATE SET
                    content = excluded.content,
                    updated_at = CURRENT_TIMESTAMP
                `).run(journalDate, jTitle, jContent.trim());

                db.prepare('UPDATE timeline_events SET is_applied = 1 WHERE id = ?').run(eventId);
              }
            } catch (jErr: any) {
              console.warn('15분 이상 방문지 자동 일기 반영 중 오류:', jErr.message);
            }
          }
        }
        visitsCount++;
      } else {
        let totalDistMeters = 0;
        const rawPath: [number, number][] = [];
        for (let i = 0; i < segPts.length; i++) {
          rawPath.push([segPts[i].lat, segPts[i].lng]);
          if (i > 0) {
            totalDistMeters += getDistanceMeters(segPts[i - 1].lat, segPts[i - 1].lng, segPts[i].lat, segPts[i].lng);
          }
        }

        const distKm = totalDistMeters / 1000;
        const hours = Math.max(0.01, (endMs - startMs) / 3600000);
        const avgSpeedKmH = distKm / hours;

        const isVehicle = avgSpeedKmH >= 15 || distKm >= 1.0;
        const actTitle = isVehicle ? '차량 이동' : '도보 이동';
        const actType = isVehicle ? 'IN_PASSENGER_VEHICLE' : 'WALKING';
        const desc = `이동 거리: ${distKm.toFixed(1)}km, 소요 시간: ${durationMin}분`;

        const startPt = segPts[0];
        const endPt = segPts[segPts.length - 1];
        const eventId = generateEventId('owntracks', startTime, actTitle, startPt.lat, startPt.lng, deviceDiscriminator);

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
        });

        const res = insertEvent.run(
          eventId,
          journalDate,
          startTime,
          actTitle,
          desc,
          startPt.lat,
          startPt.lng,
          metaJson,
          assignedUserId,
          assignedDeviceId
        );

        if (res.changes > 0) eventsCreated++;
        activitiesCount++;
      }

      const statKey = userDisplayName;
      const cur = userStats.get(statKey) || { name: userDisplayName, count: 0 };
      cur.count += segPts.length;
      userStats.set(statKey, cur);
    }
  }

  // 7. 마지막 동기화 일시 및 통계 설정에 기록
  const latestTimestamp = validPoints[validPoints.length - 1].timestamp;
  const latestKst = toKstTime(latestTimestamp);
  const updateSettings = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  updateSettings.run('relay_last_synced_at', latestTimestamp);
  updateSettings.run('relay_last_synced_kst', latestKst.displayStr);
  updateSettings.run('relay_last_sync_count', String(validPoints.length));

  const statsSummary = Array.from(userStats.values()).map(s => `${s.name}: ${s.count}건`).join(', ');

  return {
    success: true,
    totalPoints: validPoints.length,
    eventsCreated,
    visitsCount,
    activitiesCount,
    latestTimestamp,
    latestTimestampKst: latestKst.displayStr,
    userStats: Array.from(userStats.values()),
    message: `위치 데이터 ${validPoints.length}건 동기화 완료 (${statsSummary || '가족'}). 체류 ${visitsCount}곳, 이동 ${activitiesCount}구간 등록됨.`
  };
});

import { attachPhotosToEvents } from '../../utils/photoStorage';

export default defineEventHandler(async (event) => {
  const date = getRouterParam(event, 'date');
  if (!date) {
    throw createError({ statusCode: 400, statusMessage: 'Date parameter is required' });
  }

  const db = getDb();

  // 일기 조회
  let journal = db.prepare('SELECT * FROM journals WHERE date = ?').get(date) as any;

  if (!journal) {
    // 저장된 일기가 없으면 기본 객체 반환
    journal = {
      date,
      title: '',
      content: '',
      weather: 'sunny',
      mood: 'good',
      tags: '',
      isNew: true
    };
  } else {
    journal.isNew = false;
  }

  let session: any = null;
  try {
    session = await auth.api.getSession({ headers: event.headers });
  } catch {
    session = null;
  }
  const activeOrgId = session?.session?.activeOrganizationId || null;

  // 타임라인 이벤트 목록 조회 (숨김/제외 처리되지 않은 이벤트만 시간순 정렬)
  let eventsSql = `
    SELECT 
      e.*,
      u.name as user_name,
      u.image as user_image,
      d.device_name,
      d.color as device_color
    FROM timeline_events e
    LEFT JOIN user u ON e.user_id = u.id
    LEFT JOIN user_devices d ON d.id = (
      SELECT d2.id
      FROM user_devices d2
      WHERE e.device_id IS NOT NULL AND e.device_id != ''
        AND (e.user_id IS NULL OR d2.user_id = e.user_id)
        AND (
          LOWER(d2.device_id) = LOWER(e.device_id)
          OR (d2.tracker_id IS NOT NULL AND d2.tracker_id != '' AND LOWER(d2.tracker_id) = LOWER(e.device_id))
        )
      ORDER BY
        CASE WHEN e.user_id IS NOT NULL AND d2.user_id = e.user_id THEN 0 ELSE 1 END,
        CASE WHEN LOWER(d2.device_id) = LOWER(e.device_id) THEN 0 ELSE 1 END,
        d2.created_at DESC
      LIMIT 1
    )
    WHERE e.journal_date = ? AND (e.is_hidden IS NULL OR e.is_hidden = 0)
  `;
  const eventParams: any[] = [date];
  if (activeOrgId) {
    eventsSql += ` AND (
      e.user_id IN (SELECT userId FROM member WHERE organizationId = ?)
      OR e.user_id IS NULL
      OR (e.device_id IS NOT NULL AND e.device_id != '' AND e.device_id IN (SELECT device_id FROM user_devices WHERE organization_id = ?))
      OR (e.device_id IS NOT NULL AND e.device_id != '' AND LOWER(e.device_id) IN (SELECT LOWER(tracker_id) FROM user_devices WHERE organization_id = ? AND tracker_id IS NOT NULL AND tracker_id != ''))
    )`;
    eventParams.push(activeOrgId, activeOrgId, activeOrgId);
  }
  eventsSql += ` ORDER BY e.timestamp ASC`;

  const events = db.prepare(eventsSql).all(...eventParams) as any[];

  const journalContent = journal?.content || '';

  // 해당 일자의 전체 위치 활동 순번 맵 (Activity 화면 및 전체 지도와 100% 동일한 순번)
  let locSql = `
    SELECT *
    FROM timeline_events
    WHERE journal_date = ? AND (source = 'timeline' OR source = 'owntracks') AND lat IS NOT NULL AND lng IS NOT NULL AND lat != 0 AND lng != 0
  `;
  const locParams: any[] = [date];
  if (activeOrgId) {
    locSql += ` AND (
      user_id IN (SELECT userId FROM member WHERE organizationId = ?)
      OR user_id IS NULL
      OR device_id IN (SELECT device_id FROM user_devices WHERE organization_id = ?)
    )`;
    locParams.push(activeOrgId, activeOrgId);
  }
  locSql += ` ORDER BY timestamp ASC`;

  const allDayLocationRows = db.prepare(locSql).all(...locParams) as any[];

  const refinedDayLocations = refineTimelineEvents(allDayLocationRows);
  const totalLoc = refinedDayLocations.length;
  const activityIndexMap = new Map<string, {
    index: number;
    isStart: boolean;
    isEnd: boolean;
    durationMinutes: number | null;
    isActivity: boolean;
    activityType: string | null;
    distanceMeters: number | null;
  }>();

  refinedDayLocations.forEach((item, idx) => {
    activityIndexMap.set(item.id, {
      index: idx + 1,
      isStart: idx === 0,
      isEnd: idx === totalLoc - 1 && totalLoc > 1,
      durationMinutes: item.duration_minutes,
      isActivity: item.is_activity,
      activityType: item.activity_type,
      distanceMeters: item.distance_meters
    });
  });

  // JSON 파싱 및 activity 반영 여부 필터링
  // - 수동 등록(manual) 및 결제 내역(card 등)은 항상 타임라인에 표시
  // - 외부 수집 활동(timeline, owntracks, chrome 등)은:
  //   1) 아직 일기 본문이 비어있는 날(!journalContent)은 당일 전체 활동을 보여주어 일기 작성 및 활동 요약 삽입을 지원
  //   2) 일기 본문이 작성된 날은 본문에 언급/반영된 항목만 깔끔하게 노출
  const appliedEvents = events
    .map(ev => {
      let meta = {};
      try {
        meta = ev.metadata_json ? JSON.parse(ev.metadata_json) : {};
      } catch {
        meta = {};
      }
      const nodeMeta = activityIndexMap.get(ev.id);
      return {
        ...ev,
        metadata: meta,
        activity_node_number: nodeMeta ? nodeMeta.index : null,
        is_start: nodeMeta ? nodeMeta.isStart : false,
        is_end: nodeMeta ? nodeMeta.isEnd : false,
        duration_minutes: nodeMeta ? nodeMeta.durationMinutes : null,
        is_activity: nodeMeta ? nodeMeta.isActivity : false,
        activity_type: nodeMeta ? nodeMeta.activityType : null,
        distance_meters: nodeMeta ? nodeMeta.distanceMeters : null
      };
    })
    .filter(ev => {
      if (ev.is_hidden === 1) return false;

      // 수동 입력 항목 및 결제 내역은 타임라인에 기본 표시
      if (ev.source !== 'timeline' && ev.source !== 'owntracks' && ev.source !== 'chrome') {
        return true;
      }

      // 1. 이미 일기에 반영(is_applied === 1)된 장소는 일기 본문 글귀를 지우더라도 좌측 타임라인 및 지도에 계속 유지!
      if (ev.is_applied === 1) return true;

      // 2. 또는 일기 본문에 명시적인 ID 주석(<!-- id:... -->)이 존재하는 경우 유지
      const hasId = Boolean(ev.id && journalContent.includes(ev.id));
      if (hasId) return true;

      // 3. ID 마커가 전혀 없는 수동 작성 일기인 경우에만 [시간 + 장소명]으로 폴백 확인
      if (journalContent) {
        const evTime = ev.timestamp && ev.timestamp.includes('T') ? ev.timestamp.split('T')[1].substring(0, 5) : '';
        const hasAnyIdInJournal = journalContent.includes('<!-- id:');
        if (!hasAnyIdInJournal && evTime) {
          const displayTitle = (ev.custom_title || ev.title || '').trim();
          const isGenericTitle = ['차량 이동', '도보', '이동', '위치 기록', '정지'].includes(ev.title);
          const titleMatches = Boolean(
            !isGenericTitle &&
            ((displayTitle && journalContent.includes(displayTitle)) || (ev.title && journalContent.includes(ev.title)))
          );
          return titleMatches && journalContent.includes(evTime);
        }
      }

      return false;
    });

  attachPhotosToEvents(db, appliedEvents);

  return {
    journal,
    events: appliedEvents
  };
});

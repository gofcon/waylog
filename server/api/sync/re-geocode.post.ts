export default defineEventHandler(async () => {
  const db = getDb();

  // 카카오 API 키 가져오기 (.env 우선, DB fallback)
  const kakaoApiKey = getKakaoApiKey();

  // 위치 좌표가 있는 타임라인 이벤트 조회
  const events = db.prepare(`
    SELECT id, lat, lng, title, description
    FROM timeline_events
    WHERE source = 'timeline' AND lat IS NOT NULL AND lng IS NOT NULL
  `).all() as { id: string; lat: number; lng: number; title: string; description: string }[];

  if (events.length === 0) {
    return {
      success: true,
      updatedCount: 0,
      message: '변환할 위치 이벤트가 없습니다.'
    };
  }

  // 중복 외부 호출 방지를 위해 유니크 좌표 그룹핑 (약 10m 단위)
  const uniqueCoords = new Map<string, { lat: number; lng: number; eventIds: string[] }>();
  for (const ev of events) {
    const key = `${ev.lat.toFixed(4)},${ev.lng.toFixed(4)}`;
    if (!uniqueCoords.has(key)) {
      uniqueCoords.set(key, { lat: ev.lat, lng: ev.lng, eventIds: [] });
    }
    uniqueCoords.get(key)!.eventIds.push(ev.id);
  }

  const updateStmt = db.prepare(`
    UPDATE timeline_events
    SET title = ?, description = ?
    WHERE id = ?
  `);

  let updatedCount = 0;
  let dbCachedCount = 0;
  let newApiCount = 0;

  // 순차적으로 지오코딩 수행 (DB 캐시 우선 조회)
  for (const [_, item] of uniqueCoords.entries()) {
    try {
      const geo = await reverseGeocode(item.lat, item.lng, kakaoApiKey);
      if (geo && geo.title) {
        if (geo.fromCache) {
          dbCachedCount++;
        } else {
          newApiCount++;
        }

        for (const id of item.eventIds) {
          updateStmt.run(geo.title, geo.address, id);
          updatedCount++;
        }
      }
      // 캐시 미적중 & 카카오 키가 없을 때만 OSM 매너 딜레이
      if (!geo?.fromCache && !kakaoApiKey) {
        await new Promise(r => setTimeout(r, 200));
      }
    } catch (err: any) {
      console.warn(`좌표 변환 실패 (${item.lat}, ${item.lng}):`, err.message);
    }
  }

  return {
    success: true,
    updatedCount,
    uniquePlacesCount: uniqueCoords.size,
    dbCachedCount,
    newApiCount,
    usedProvider: kakaoApiKey ? 'Kakao Local API' : 'OpenStreetMap (Nominatim)',
    message: `장소명 변환 완료 (총 ${uniqueCoords.size}곳): DB 캐시 활용 ${dbCachedCount}곳, 신규 API 호출 ${newApiCount}곳 (총 ${updatedCount}개 이벤트 갱신)`
  };
});

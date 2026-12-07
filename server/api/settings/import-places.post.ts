import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import { DEFAULT_LOCATION_RADIUS_METERS } from '../../utils/locationMatcher';
import { validateExternalMapUrl } from '../../utils/security';

interface ImportedPlace {
  title: string;
  address: string;
  lat: number;
  lng: number;
  source: string;
}

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const rawUrl = (body.url || '').trim();
  const fileContent = body.fileContent;
  const fileName = body.fileName || '';

  const places: ImportedPlace[] = [];
  let folderName = '';

  // 1. 파일 내용(JSON / GeoJSON / CSV) 파싱 (Google Takeout 등)
  if (fileContent && typeof fileContent === 'string') {
    try {
      const trimmed = fileContent.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        const json = JSON.parse(trimmed);
        
        // GeoJSON 형태 (features)
        if (json.features && Array.isArray(json.features)) {
          for (const feat of json.features) {
            const coords = feat.geometry?.coordinates;
            if (coords && coords.length >= 2) {
              const lng = parseFloat(coords[0]);
              const lat = parseFloat(coords[1]);
              const title = feat.properties?.Title || feat.properties?.name || feat.properties?.title || '가져온 장소';
              const address = feat.properties?.Location?.Address || feat.properties?.address || '';
              if (!isNaN(lat) && !isNaN(lng)) {
                places.push({ title, address, lat, lng, source: 'google' });
              }
            }
          }
        } else if (Array.isArray(json)) {
          // 배열 형태
          for (const item of json) {
            const lat = parseFloat(item.lat || item.latitude || item.py);
            const lng = parseFloat(item.lng || item.lon || item.longitude || item.px);
            const title = item.title || item.name || '가져온 장소';
            const address = item.address || item.roadAddress || '';
            if (!isNaN(lat) && !isNaN(lng)) {
              places.push({ title, address, lat, lng, source: 'import' });
            }
          }
        }
      } else {
        // 간단한 CSV 라인 파싱 (제목, 위도, 경도, 주소)
        const lines = trimmed.split(/\r?\n/);
        for (const line of lines) {
          const parts = line.split(',').map(s => s.trim().replace(/^["']|["']$/g, ''));
          if (parts.length >= 3) {
            const lat = parseFloat(parts[1]);
            const lng = parseFloat(parts[2]);
            if (!isNaN(lat) && !isNaN(lng)) {
              places.push({
                title: parts[0] || '가져온 장소',
                lat,
                lng,
                address: parts[3] || '',
                source: 'csv'
              });
            }
          }
        }
      }
    } catch (err: any) {
      throw createError({
        statusCode: 400,
        statusMessage: `파일 파싱 오류: ${err.message}`
      });
    }
  }

  // 2. URL 파싱 (네이버 지도 & 구글 지도 - SSRF 방지 도메인 화이트리스트 적용)
  if (rawUrl) {
    try {
      let validatedUrl = validateExternalMapUrl(rawUrl);
      let targetUrl = validatedUrl.toString();

      // 단축 URL 리다이렉트 추적 (naver.me 또는 goo.gl 등, 리다이렉트 대상도 재검증)
      if (validatedUrl.hostname === 'naver.me' || validatedUrl.hostname.endsWith('goo.gl')) {
        try {
          const redirectRes = await fetch(targetUrl, {
            redirect: 'manual',
            signal: AbortSignal.timeout(8000),
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
            }
          });
          const loc = redirectRes.headers.get('location');
          if (loc) {
            const resolved = loc.startsWith('/') ? new URL(loc, targetUrl).toString() : loc;
            validatedUrl = validateExternalMapUrl(resolved);
            targetUrl = validatedUrl.toString();
          }
        } catch {
          // 리다이렉트 추적 실패 시 원본 URL 유지
        }
      }

      // A. 네이버 지도 (Naver Map)
      if (validatedUrl.hostname.endsWith('naver.com') || validatedUrl.hostname === 'naver.me') {
        // A-1. 네이버 지도 공유 폴더 (MY플레이스 저장 목록)
        const folderMatch = targetUrl.match(/sharedPlace\/folder\/([a-zA-Z0-9_-]+)/) || targetUrl.match(/shares\/([a-zA-Z0-9_-]+)/);
        if (folderMatch) {
          const shareId = folderMatch[1];
          const naverApiUrl = `https://pages.map.naver.com/save-pages/api/maps-bookmark/v3/shares/${shareId}/bookmarks?start=0&limit=300`;
          
          const apiRes = await fetch(naverApiUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              'Referer': 'https://pages.map.naver.com/',
              'Accept-Language': 'ko-KR,ko;q=0.9'
            }
          });

          if (!apiRes.ok) {
            throw new Error(`네이버 지도 공유 목록을 불러올 수 없습니다 (상태코드: ${apiRes.status})`);
          }

          const naverData = await apiRes.json();
          folderName = naverData.folder?.name || '네이버 지도 저장 목록';

          if (naverData.bookmarkList && Array.isArray(naverData.bookmarkList)) {
            for (const b of naverData.bookmarkList) {
              const lat = parseFloat(b.py);
              const lng = parseFloat(b.px);
              const title = (b.name || b.displayName || '네이버 장소').trim();
              const address = (b.address || b.roadAddress || '').trim();

              if (!isNaN(lat) && !isNaN(lng)) {
                places.push({
                  title,
                  address,
                  lat,
                  lng,
                  source: 'naver'
                });
              }
            }
          }
        } else {
          // A-2. 네이버 지도 개별 장소 (place/{placeId} 또는 entry/place/{placeId})
          const placeMatch = targetUrl.match(/place\/(\d+)/);
          if (placeMatch) {
            const sid = placeMatch[1];
            const summaryUrl = `https://map.naver.com/p/api/place/summary/${sid}`;
            const sumRes = await fetch(summaryUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Referer': 'https://map.naver.com/',
                'Accept-Language': 'ko-KR,ko;q=0.9'
              }
            });

            if (sumRes.ok) {
              const sumData = await sumRes.json();
              const d = sumData.data?.placeDetail;
              if (d && d.coordinate) {
                const lat = parseFloat(d.coordinate.latitude);
                const lng = parseFloat(d.coordinate.longitude);
                const title = d.name || '네이버 장소';
                const address = d.address?.roadAddress || d.address?.jibunAddress || '';
                if (!isNaN(lat) && !isNaN(lng)) {
                  places.push({ title, address, lat, lng, source: 'naver' });
                }
              }
            }
          }
        }
      }

      // B. 구글 지도 (Google Maps)
      else if (validatedUrl.hostname.endsWith('google.com') || validatedUrl.hostname.endsWith('goo.gl')) {
        // 단축 URL 2차 팔로우 (최종 목적지 확인 - 리다이렉트 도메인 재검증)
        let finalGoogleUrl = targetUrl;
        if (!finalGoogleUrl.includes('@')) {
          try {
            let current = validateExternalMapUrl(finalGoogleUrl).toString();
            for (let hop = 0; hop < 3; hop++) {
              const gRes = await fetch(current, {
                redirect: 'manual',
                signal: AbortSignal.timeout(8000),
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
                  'Accept-Language': 'ko-KR,ko;q=0.9'
                }
              });
              const loc = gRes.headers.get('location');
              if (!loc) break;
              const nextUrl = loc.startsWith('/') ? new URL(loc, current).toString() : loc;
              current = validateExternalMapUrl(nextUrl).toString();
              if (current.includes('@')) break;
            }
            finalGoogleUrl = current;
          } catch {}
        }

        // 위경도 추출 (@lat,lng 또는 ?q=lat,lng)
        let lat = NaN;
        let lng = NaN;
        const atMatch = finalGoogleUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
        if (atMatch) {
          lat = parseFloat(atMatch[1]);
          lng = parseFloat(atMatch[2]);
        } else {
          const qMatch = finalGoogleUrl.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/);
          if (qMatch) {
            lat = parseFloat(qMatch[1]);
            lng = parseFloat(qMatch[2]);
          }
        }

        // 장소명 추출 (/place/장소명/)
        let title = '구글 지도 장소';
        const titleMatch = finalGoogleUrl.match(/\/place\/([^\/@?]+)/);
        if (titleMatch) {
          title = decodeURIComponent(titleMatch[1].replace(/\+/g, ' ')).trim();
        }

        if (!isNaN(lat) && !isNaN(lng)) {
          places.push({
            title,
            address: '',
            lat,
            lng,
            source: 'google'
          });
        }
      } else {
        throw new Error('지원되지 않는 URL 형식입니다. 네이버 지도 또는 구글 지도 링크를 입력해주세요.');
      }
    } catch (err: any) {
      throw createError({
        statusCode: 400,
        statusMessage: `장소 링크 분석 실패: ${err.message}`
      });
    }
  }

  if (places.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 장소 및 GPS 좌표를 추출하지 못했습니다. 링크나 파일을 확인해주세요.'
    });
  }

  // 3. SQLite DB(location_cache)에 중복 검사 및 지능형 저장
  const db = getDb();
  const savedPlaces: any[] = [];
  let newCount = 0;
  let existingCount = 0;

  const checkStmt = db.prepare(`SELECT coord_key, title, address FROM location_cache WHERE coord_key = ?`);
  const insertStmt = db.prepare(`
    INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `);
  const updateAddressStmt = db.prepare(`
    UPDATE location_cache
    SET address = ?, updated_at = CURRENT_TIMESTAMP
    WHERE coord_key = ? AND (address IS NULL OR address = '')
  `);

  const tx = db.transaction((items: ImportedPlace[]) => {
    for (const p of items) {
      const coordKey = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
      const existing = checkStmt.get(coordKey) as any;

      if (existing) {
        // 이미 존재하는 장소: 사용자가 수정한 커스텀 표시명을 보존하기 위해 title은 유지하고 주소만 보강
        existingCount++;
        if (p.address) {
          updateAddressStmt.run(p.address, coordKey);
        }
        savedPlaces.push({
          coord_key: coordKey,
          lat: p.lat,
          lng: p.lng,
          title: existing.title, // 기존에 저장된(또는 수정한) 표시명 유지
          address: existing.address || p.address,
          source: p.source,
          is_new: false
        });
      } else {
        // 신규 장소: 신규 삽입 (기본 최소 반경 30m)
        newCount++;
        insertStmt.run(coordKey, p.lat, p.lng, p.title, p.address || '', p.source, DEFAULT_LOCATION_RADIUS_METERS);
        savedPlaces.push({
          coord_key: coordKey,
          lat: p.lat,
          lng: p.lng,
          title: p.title,
          address: p.address,
          source: p.source,
          radius: DEFAULT_LOCATION_RADIUS_METERS,
          is_new: true
        });
      }
    }
  });

  tx(places);
  clearMemoryCache();

  let message = '';
  if (newCount === 0) {
    message = `가져온 ${existingCount}개 장소가 이미 모두 등록되어 있습니다. (기존 데이터 유지)`;
  } else if (existingCount === 0) {
    message = `신규 장소 ${newCount}개가 성공적으로 등록되었습니다!`;
  } else {
    message = `신규 장소 ${newCount}개가 추가되었습니다. (기존 ${existingCount}개 등록 유지)`;
  }

  return {
    success: true,
    message,
    folderName: folderName || fileName || '가져온 장소',
    totalCount: places.length,
    newCount,
    existingCount,
    places: savedPlaces
  };
});


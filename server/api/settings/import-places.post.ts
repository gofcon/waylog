import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  findRadiusDuplicate,
  formatCoordKey,
  type SavedLocationCandidate
} from '../../utils/locationMatcher';
import { resolveLocationActor, validateExternalMapUrl } from '../../utils/security';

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
  const requestedScope = body.scope === 'system' ? 'system' : 'personal';

  const actor = await resolveLocationActor(event);
  if (requestedScope === 'system' && !actor.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: '시스템 공용 위치 가져오기는 관리자만 실행할 수 있습니다.'
    });
  }
  const targetUserId = requestedScope === 'system' ? null : (actor.userId || null);
  const scopeLabel = targetUserId ? '내 커스텀' : '시스템 공용';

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

      // 단축 URL 리다이렉트 추적 (naver.me, goo.gl 등 최대 5홉, 각 홉마다 도메인 화이트리스트 재검증)
      const MAX_REDIRECT_HOPS = 5;
      for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
        const hasNaverTarget =
          /\/(?:sharedPlace|myPlace)\/folder\/[a-zA-Z0-9_-]+/.test(targetUrl) ||
          /\/shares\/[a-zA-Z0-9_-]+/.test(targetUrl) ||
          /\/place\/\d+/.test(targetUrl);

        const shouldFollow =
          validatedUrl.hostname === 'naver.me' ||
          validatedUrl.hostname.endsWith('goo.gl') ||
          (validatedUrl.hostname.endsWith('naver.com') && !hasNaverTarget);
        if (!shouldFollow) break;

        try {
          const redirectRes = await fetch(targetUrl, {
            redirect: 'manual',
            signal: AbortSignal.timeout(8000),
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
            }
          });
          const loc = redirectRes.headers.get('location');
          if (!loc) break;
          const resolved = loc.startsWith('/') ? new URL(loc, targetUrl).toString() : loc;
          validatedUrl = validateExternalMapUrl(resolved);
          targetUrl = validatedUrl.toString();
        } catch {
          break;
        }
      }

      // A. 네이버 지도 (Naver Map)
      if (validatedUrl.hostname.endsWith('naver.com') || validatedUrl.hostname === 'naver.me') {
        // A-1. 네이버 지도 공유 폴더 (MY플레이스 저장 목록)
        const folderMatch =
          targetUrl.match(/sharedPlace\/folder\/([a-zA-Z0-9_-]+)/) ||
          targetUrl.match(/myPlace\/folder\/([a-zA-Z0-9_-]+)/) ||
          targetUrl.match(/\/folder\/([a-zA-Z0-9_-]+)/) ||
          targetUrl.match(/shares\/([a-zA-Z0-9_-]+)/);
        if (folderMatch) {
          const shareId = folderMatch[1];
          const PAGE_SIZE = 300;
          const MAX_PAGES = 5;

          for (let page = 0; page < MAX_PAGES; page++) {
            const start = page * PAGE_SIZE;
            const naverApiUrl = `https://pages.map.naver.com/save-pages/api/maps-bookmark/v3/shares/${shareId}/bookmarks?start=${start}&limit=${PAGE_SIZE}`;

            const apiRes = await fetch(naverApiUrl, {
              signal: AbortSignal.timeout(8000),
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
            if (!folderName) {
              folderName = naverData.folder?.name || '네이버 지도 저장 목록';
            }

            const batchList = Array.isArray(naverData.bookmarkList) ? naverData.bookmarkList : [];
            for (const b of batchList) {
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

            const totalBookmarks = Number(naverData.folder?.bookmarkCount || 0);
            if (batchList.length < PAGE_SIZE || (totalBookmarks > 0 && start + batchList.length >= totalBookmarks)) {
              break;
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

  // 3. DB(location_cache)에 반경(radius) 기반 중복 검사 및 고속 배치 저장 (Vercel/Turso 타임아웃 방지)
  const db = await getDb();

  // 임포트 대상 좌표의 바운딩 박스로 기존 저장 위치를 한 번에 조회
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of places) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const pad = 0.012;
  const scopeSql = targetUserId ? 'AND user_id = ?' : 'AND user_id IS NULL';
  const poolArgs: any[] = [
    DEFAULT_LOCATION_RADIUS_METERS,
    minLat - pad,
    maxLat + pad,
    minLng - pad,
    maxLng + pad
  ];
  if (targetUserId) {
    poolArgs.push(targetUserId);
  }

  const existingPool: SavedLocationCandidate[] = Number.isFinite(minLat)
    ? await db.all<SavedLocationCandidate>(
        `
        SELECT id, coord_key, lat, lng, title, address, source, COALESCE(radius, ?) as radius, user_id
        FROM location_cache
        WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?
          ${scopeSql}
      `,
        poolArgs
      )
    : [];

  const savedPlaces: any[] = [];
  let newCount = 0;
  let existingCount = 0;
  const writeStatements: { sql: string; args: any[] }[] = [];

  for (const p of places) {
    const coordKey = formatCoordKey(p.lat, p.lng, 5);
    // 완전 중복(동일 명칭이 반경/동일주소 내 존재)은 제외, 서로 다른 상호명은 인접/동일 건물이라도 각각 순번 id로 별도 저장
    const dup = findRadiusDuplicate(existingPool, p.lat, p.lng, {
      mode: 'namedPlace',
      title: p.title,
      address: p.address,
      radiusMeters: DEFAULT_LOCATION_RADIUS_METERS
    });

    if (dup) {
      existingCount++;
      if (p.address && !dup.address && dup.id !== undefined) {
        writeStatements.push({
          sql: `UPDATE location_cache SET address = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND (address IS NULL OR address = '')`,
          args: [p.address, dup.id]
        });
        dup.address = p.address;
      }
      savedPlaces.push({
        id: dup.id,
        coord_key: dup.coord_key || coordKey,
        lat: p.lat,
        lng: p.lng,
        title: dup.title,
        address: dup.address || p.address,
        source: p.source,
        is_new: false
      });
    } else {
      newCount++;
      writeStatements.push({
        sql: `INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, user_id, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        args: [coordKey, p.lat, p.lng, p.title, p.address || '', p.source, DEFAULT_LOCATION_RADIUS_METERS, targetUserId]
      });
      // 같은 임포트 묶음 내부 중복 방지를 위해 풀에도 즉시 추가
      existingPool.push({
        coord_key: coordKey,
        lat: p.lat,
        lng: p.lng,
        title: p.title,
        address: p.address || '',
        source: p.source,
        radius: DEFAULT_LOCATION_RADIUS_METERS,
        user_id: targetUserId
      });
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

  // 100건 단위 write batch로 한 번에 커밋 (281건도 3번의 왕복으로 ~200ms 내 완료)
  const WRITE_CHUNK = 100;
  for (let i = 0; i < writeStatements.length; i += WRITE_CHUNK) {
    await db.batch(writeStatements.slice(i, i + WRITE_CHUNK));
  }

  clearMemoryCache();

  let message = '';
  if (newCount === 0) {
    message = `[${scopeLabel}] 가져온 ${existingCount}개 장소가 이미 모두 등록되어 있습니다. (기존 데이터 유지)`;
  } else if (existingCount === 0) {
    message = `[${scopeLabel}] 신규 장소 ${newCount}개가 성공적으로 등록되었습니다!`;
  } else {
    message = `[${scopeLabel}] 신규 장소 ${newCount}개가 추가되었습니다. (기존 ${existingCount}개 등록 유지)`;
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


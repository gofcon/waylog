import { validateExternalMapUrl } from './security'
import { parseGoogleMapsUrl, type ImportedPlace } from './placeImportParser'

/**
 * 네이버·구글 지도 공유 링크에서 장소 목록 가져오기 (외부 요청, SSRF 방지 도메인 화이트리스트 재검증)
 * - 네이버: 공유 폴더(MY플레이스) 목록, 개별 장소
 * - 구글: 단축 URL 추적 후 @lat,lng / ?q= 좌표와 /place/장소명 추출
 */
export async function fetchPlacesFromMapUrl(rawUrl: string): Promise<{ places: ImportedPlace[], folderName: string }> {
  const places: ImportedPlace[] = []
  let folderName = ''

  let validatedUrl = validateExternalMapUrl(rawUrl)
  let targetUrl = validatedUrl.toString()

  // 단축 URL 리다이렉트 추적 (naver.me, goo.gl 등 최대 5홉, 각 홉마다 도메인 화이트리스트 재검증)
  const MAX_REDIRECT_HOPS = 5
  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    const hasNaverTarget
      = /\/(?:sharedPlace|myPlace)\/folder\/[a-zA-Z0-9_-]+/.test(targetUrl)
        || /\/shares\/[a-zA-Z0-9_-]+/.test(targetUrl)
        || /\/place\/\d+/.test(targetUrl)

    const shouldFollow
      = validatedUrl.hostname === 'naver.me'
        || validatedUrl.hostname.endsWith('goo.gl')
        || (validatedUrl.hostname.endsWith('naver.com') && !hasNaverTarget)
    if (!shouldFollow) break

    try {
      const redirectRes = await fetch(targetUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
        }
      })
      const loc = redirectRes.headers.get('location')
      if (!loc) break
      const resolved = loc.startsWith('/') ? new URL(loc, targetUrl).toString() : loc
      validatedUrl = validateExternalMapUrl(resolved)
      targetUrl = validatedUrl.toString()
    } catch {
      break
    }
  }

  // A. 네이버 지도 (Naver Map)
  if (validatedUrl.hostname.endsWith('naver.com') || validatedUrl.hostname === 'naver.me') {
    // A-1. 네이버 지도 공유 폴더 (MY플레이스 저장 목록)
    const folderMatch
      = targetUrl.match(/sharedPlace\/folder\/([a-zA-Z0-9_-]+)/)
        || targetUrl.match(/myPlace\/folder\/([a-zA-Z0-9_-]+)/)
        || targetUrl.match(/\/folder\/([a-zA-Z0-9_-]+)/)
        || targetUrl.match(/shares\/([a-zA-Z0-9_-]+)/)
    if (folderMatch) {
      const shareId = folderMatch[1]
      const PAGE_SIZE = 300
      const MAX_PAGES = 5

      for (let page = 0; page < MAX_PAGES; page++) {
        const start = page * PAGE_SIZE
        const naverApiUrl = `https://pages.map.naver.com/save-pages/api/maps-bookmark/v3/shares/${shareId}/bookmarks?start=${start}&limit=${PAGE_SIZE}`

        const apiRes = await fetch(naverApiUrl, {
          signal: AbortSignal.timeout(8000),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            'Referer': 'https://pages.map.naver.com/',
            'Accept-Language': 'ko-KR,ko;q=0.9'
          }
        })

        if (!apiRes.ok) {
          throw new Error(`네이버 지도 공유 목록을 불러올 수 없습니다 (상태코드: ${apiRes.status})`)
        }

        const naverData = await apiRes.json()
        if (!folderName) {
          folderName = naverData.folder?.name || '네이버 지도 저장 목록'
        }

        const batchList = Array.isArray(naverData.bookmarkList) ? naverData.bookmarkList : []
        for (const b of batchList) {
          const lat = parseFloat(b.py)
          const lng = parseFloat(b.px)
          const title = (b.name || b.displayName || '네이버 장소').trim()
          const address = (b.address || b.roadAddress || '').trim()

          if (!isNaN(lat) && !isNaN(lng)) {
            places.push({
              title,
              address,
              lat,
              lng,
              source: 'naver'
            })
          }
        }

        const totalBookmarks = Number(naverData.folder?.bookmarkCount || 0)
        if (batchList.length < PAGE_SIZE || (totalBookmarks > 0 && start + batchList.length >= totalBookmarks)) {
          break
        }
      }
    } else {
      // A-2. 네이버 지도 개별 장소 (place/{placeId} 또는 entry/place/{placeId})
      const placeMatch = targetUrl.match(/place\/(\d+)/)
      if (placeMatch) {
        const sid = placeMatch[1]
        const summaryUrl = `https://map.naver.com/p/api/place/summary/${sid}`
        const sumRes = await fetch(summaryUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Referer': 'https://map.naver.com/',
            'Accept-Language': 'ko-KR,ko;q=0.9'
          }
        })

        if (sumRes.ok) {
          const sumData = await sumRes.json()
          const d = sumData.data?.placeDetail
          if (d && d.coordinate) {
            const lat = parseFloat(d.coordinate.latitude)
            const lng = parseFloat(d.coordinate.longitude)
            const title = d.name || '네이버 장소'
            const address = d.address?.roadAddress || d.address?.jibunAddress || ''
            if (!isNaN(lat) && !isNaN(lng)) {
              places.push({ title, address, lat, lng, source: 'naver' })
            }
          }
        }
      }
    }
  } else if (validatedUrl.hostname.endsWith('google.com') || validatedUrl.hostname.endsWith('goo.gl')) {
    // 단축 URL 2차 팔로우 (최종 목적지 확인 - 리다이렉트 도메인 재검증)
    let finalGoogleUrl = targetUrl
    if (!finalGoogleUrl.includes('@')) {
      try {
        let current = validateExternalMapUrl(finalGoogleUrl).toString()
        for (let hop = 0; hop < 3; hop++) {
          const gRes = await fetch(current, {
            redirect: 'manual',
            signal: AbortSignal.timeout(8000),
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              'Accept-Language': 'ko-KR,ko;q=0.9'
            }
          })
          const loc = gRes.headers.get('location')
          if (!loc) break
          const nextUrl = loc.startsWith('/') ? new URL(loc, current).toString() : loc
          current = validateExternalMapUrl(nextUrl).toString()
          if (current.includes('@')) break
        }
        finalGoogleUrl = current
      } catch { /* ignore */ }
    }

    const googlePlace = parseGoogleMapsUrl(finalGoogleUrl)
    if (googlePlace) places.push(googlePlace)
  } else {
    throw new Error('지원되지 않는 URL 형식입니다. 네이버 지도 또는 구글 지도 링크를 입력해주세요.')
  }

  return { places, folderName }
}

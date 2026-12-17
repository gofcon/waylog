/**
 * 장소 가져오기 순수 파서 (외부 요청 없음, 단위 테스트 대상)
 */
export interface ImportedPlace {
  title: string
  address: string
  lat: number
  lng: number
  source: string
}

/**
 * 파일 내용(GeoJSON / JSON 배열 / CSV "제목,위도,경도,주소") 에서 장소 추출
 * - 형식 오류는 Error 를 던짐
 */
export function parsePlacesFile(fileContent: string): ImportedPlace[] {
  const places: ImportedPlace[] = []
  const trimmed = fileContent.replace(/^\uFEFF/, '').trim()

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const json = JSON.parse(trimmed)

    // GeoJSON 형태 (features) — Google Takeout 저장한 장소
    if (json.features && Array.isArray(json.features)) {
      for (const feat of json.features) {
        const coords = feat.geometry?.coordinates
        if (coords && coords.length >= 2) {
          const lng = parseFloat(coords[0])
          const lat = parseFloat(coords[1])
          const title = feat.properties?.Title || feat.properties?.name || feat.properties?.title || '가져온 장소'
          const address = feat.properties?.Location?.Address || feat.properties?.address || ''
          if (!isNaN(lat) && !isNaN(lng)) {
            places.push({ title, address, lat, lng, source: 'google' })
          }
        }
      }
    } else if (Array.isArray(json)) {
      for (const item of json) {
        const lat = parseFloat(item.lat || item.latitude || item.py)
        const lng = parseFloat(item.lng || item.lon || item.longitude || item.px)
        const title = item.title || item.name || '가져온 장소'
        const address = item.address || item.roadAddress || ''
        if (!isNaN(lat) && !isNaN(lng)) {
          places.push({ title, address, lat, lng, source: 'import' })
        }
      }
    }
    return places
  }

  // 간단한 CSV 라인 파싱 (제목, 위도, 경도, 주소)
  for (const line of trimmed.split(/\r?\n/)) {
    const parts = line.split(',').map(s => s.trim().replace(/^["']|["']$/g, ''))
    if (parts.length >= 3) {
      const lat = parseFloat(parts[1]!)
      const lng = parseFloat(parts[2]!)
      if (!isNaN(lat) && !isNaN(lng)) {
        places.push({ title: parts[0] || '가져온 장소', lat, lng, address: parts[3] || '', source: 'csv' })
      }
    }
  }
  return places
}

/**
 * 구글 지도 URL 에서 좌표(@lat,lng 또는 ?q=/ll=)와 장소명(/place/이름/) 추출
 */
export function parseGoogleMapsUrl(url: string): ImportedPlace | null {
  let lat = NaN
  let lng = NaN
  const atMatch = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
  if (atMatch) {
    lat = parseFloat(atMatch[1]!)
    lng = parseFloat(atMatch[2]!)
  } else {
    const qMatch = url.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/)
    if (qMatch) {
      lat = parseFloat(qMatch[1]!)
      lng = parseFloat(qMatch[2]!)
    }
  }
  if (isNaN(lat) || isNaN(lng)) return null

  let title = '구글 지도 장소'
  const titleMatch = url.match(/\/place\/([^/@?]+)/)
  if (titleMatch) {
    title = decodeURIComponent(titleMatch[1]!.replace(/\+/g, ' ')).trim()
  }
  return { title, address: '', lat, lng, source: 'google' }
}

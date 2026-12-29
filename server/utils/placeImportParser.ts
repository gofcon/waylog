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
 * 파일 내용(GeoJSON / JSON 배열 / CSV) 에서 장소 추출
 * - CSV 는 열 제목(사찰명·위도·경도·주소 등)으로 열을 찾고, 제목 줄이 없으면 "제목,위도,경도,주소" 순서로 읽음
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

  const rows = parseCsvRows(trimmed)
  // 열 제목이 없으면 정해진 순서(제목, 위도, 경도, 주소)로 읽음
  const columns = findCsvColumns(rows) ?? { title: 0, lat: 1, lng: 2, addresses: [3] }
  for (const row of rows) {
    const lat = Number(row[columns.lat] || NaN)
    const lng = Number(row[columns.lng] || NaN)
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180) || (lat === 0 && lng === 0)) continue
    places.push({
      title: row[columns.title] || '가져온 장소',
      lat,
      lng,
      address: columns.addresses.map(i => row[i]).find(Boolean) || '',
      source: 'csv'
    })
  }
  return places
}

/** CSV 를 칸으로 나눔 (따옴표 안의 쉼표·줄바꿈·"" 지원) */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endCell = () => {
    row.push(cell.trim())
    cell = ''
  }
  const endRow = () => {
    endCell()
    if (row.some(Boolean)) rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    } else if (ch === '"' && !cell.trim()) {
      quoted = true
      cell = ''
    } else if (ch === ',') endCell()
    else if (ch === '\n') endRow()
    else cell += ch
  }
  endRow()
  return rows
}

const LAT_HEADER = /^(위도|lat|latitude|y좌표)$/i
/** LOT: 재난안전데이터 등 공공데이터의 경도 열 */
const LNG_HEADER = /^(경도|lng|lon|long|longitude|lot|x좌표)$/i
const TITLE_HEADER = /^(장소명|이름|명칭|상호|제목|title|name)$/i
/** 사찰명·시설명·VESTION_NM 처럼 기관마다 다른 이름 열 (행정구역·도로 이름은 제외) */
const TITLE_LIKE_HEADER = /(?<!도로|시도|시군|시군구|읍면동|지역|기관|업종)명$|_NM$/i
/** 앞에 있을수록 먼저 씀 */
const ADDRESS_HEADERS = [/^(도로명주소|ROAD_ADDR)$/i, /^(주소|address|소재지)$/i, /^(지번주소|LOTNO_ADDR)$/i, /주소$/]

interface CsvColumns {
  title: number
  lat: number
  lng: number
  addresses: number[]
}

/** 처음 몇 줄에서 열 제목 줄을 찾음. 이름은 있는데 좌표 열이 없으면 Error */
function findCsvColumns(rows: string[][]): CsvColumns | null {
  for (const row of rows.slice(0, 5)) {
    const title = [TITLE_HEADER, TITLE_LIKE_HEADER].map(re => row.findIndex(cell => re.test(cell))).find(i => i >= 0) ?? -1
    const lat = row.findIndex(cell => LAT_HEADER.test(cell))
    const lng = row.findIndex(cell => LNG_HEADER.test(cell))
    const addresses = ADDRESS_HEADERS.map(re => row.findIndex(cell => re.test(cell))).filter((n, i, all) => n >= 0 && all.indexOf(n) === i)
    if (title >= 0 && lat >= 0 && lng >= 0) return { title, lat, lng, addresses }
    if (title >= 0 && addresses.length && lat < 0 && lng < 0) {
      throw new Error('위도·경도 열이 없습니다. 주소만 있는 파일은 좌표를 추가한 뒤 가져와 주세요.')
    }
  }
  return null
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

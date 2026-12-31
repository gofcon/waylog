export const AUTO_REFLECTED_SECTION_HEADER = '### 활동 기록에서 반영된 항목'
const LEGACY_SECTION_HEADER = '### 📌 활동 기록에서 반영된 항목'

export interface JournalSyncPhoto {
  id: string
  alt?: string | null
  url?: string | null
}

export interface JournalSyncEvent {
  id: string
  timestamp?: string | null
  source?: string | null
  category?: string | null
  title?: string | null
  custom_title?: string | null
  /** 사용자가 일기에서 고쳐 쓴 장소 제목 (withEditedHeadings 가 채움) */
  edited_title?: string | null
  description?: string | null
  amount?: number | null
  /** 하루 이동 경로상의 노드 순번 (1-based) */
  nodeNumber?: number | null
  /** 해당 장소/이벤트에 연결된 사진 목록 */
  photos?: JournalSyncPhoto[]
}

export function getEventIdMarker(eventId: string): string {
  return `<!-- id:${eventId} -->`
}

function escapeMdAlt(raw: string): string {
  return raw.replace(/[\r\n]+/g, ' ').replace(/[[\]]/g, '').trim() || 'photo'
}

function extractTime(timestamp?: string | null): string {
  const ts = timestamp || ''
  return ts.includes('T') ? ts.split('T')[1]!.substring(0, 5) : ''
}

function getCandidateTitles(ev: JournalSyncEvent): string[] {
  return Array.from(
    new Set([ev.custom_title, ev.title, ev.edited_title].map(t => (t || '').trim()).filter(Boolean))
  )
}

export function formatJournalEventLine(ev: JournalSyncEvent): string {
  const time = extractTime(ev.timestamp)
  const displayTitle = (ev.custom_title || ev.title || '').trim()

  // 장소(방문/이동): 아이콘·ID 마커 없이 H2 헤딩 (`## {node번호}. {장소이름} [{시간}]`) + 연결 사진 MD
  if (ev.category === 'location') {
    const nodePrefix = ev.nodeNumber && ev.nodeNumber > 0 ? `${ev.nodeNumber}. ` : ''
    const timeSuffix = time ? ` [${time}]` : ''
    const lines = [`## ${nodePrefix}${displayTitle}${timeSuffix}`]
    if (ev.photos && ev.photos.length > 0) {
      for (const p of ev.photos) {
        const url = p.url || `/api/photos/${p.id}`
        const alt = escapeMdAlt(p.alt || displayTitle || 'photo')
        lines.push(`![${alt}](${url})`)
      }
    }
    return `${lines.join('\n')}\n`
  }

  // 메시지 · 결제 · 웹 · AI · 기타: 아이콘·ID 마커 없는 마크다운 리스트
  const timeBadge = time ? `[${time}] ` : ''
  if (ev.category?.startsWith('ai-')) {
    const url = (ev.description || '').match(/https?:\/\/[^\s<>"')]+/)?.[0]
    return `- ${timeBadge}${url ? `[${displayTitle}](${url})` : `**${displayTitle}**`}\n`
  }
  if (ev.category === 'browse' || ev.source === 'chrome') {
    return `- ${timeBadge}[${displayTitle}](${ev.description || ''})\n`
  }
  if (ev.amount) {
    return `- ${timeBadge}**${displayTitle}** (${ev.amount.toLocaleString()}원)\n`
  }
  return `- ${timeBadge}**${displayTitle}**${ev.description ? ` (${ev.description})` : ''}\n`
}

export function appendEventLinesToJournalContent(content: string, addedLines: string): string {
  if (!addedLines) return (content || '').trim()
  const base = (content || '').trimEnd()
  const trimmedAdded = addedLines.trimEnd()

  if (!base) {
    return trimmedAdded
  }
  // H2 헤딩이 포함된 경우 본문과 빈 줄로 구분해 깔끔한 마크다운 구조 유지
  if (/^##\s+/.test(trimmedAdded)) {
    return `${base}\n\n${trimmedAdded}`.trim()
  }
  return `${base}\n${trimmedAdded}`.trim()
}

const ANY_EVENT_MARKER_RE = /<!--\s*id:[^\s>]+\s*-->/
const CHILD_LINE_RE = /^[ \t]+-\s+/
const AUTO_BULLET_LINE_RE = /^\s*-\s+\*\*\[(\d{2}:\d{2})\]\*\*\s+(?:📍|🌐|💳|💬|🤖|•)\s+/
const NEW_LIST_LINE_RE = /^\s*-\s+\[(\d{2}:\d{2})\]\s+/
const NEW_HEADING_RE = /^##\s+(?:\d+\.\s+)?(.+?)(?:\s+\[(\d{2}:\d{2})\])?\s*(?:<!--\s*id:[^\s>]+\s*-->)?\s*$/
const MARKER_ID_RE = /<!--\s*id:([^\s>]+)\s*-->/
const HEADING_LINE_RE = /^#{1,6}\s+/
const PHOTO_MD_LINE_RE = /^!\[.*?\]\(\/api\/photos\/[^)]+\)/
const ANY_PHOTO_MD_LINE_RE = /^!\[.*?\]\(.+?\)/
const TIME_RE = /\[(\d{2}:\d{2})\]/

/** 한 줄이 특정 이벤트(장소 H2 또는 메시지/결제 리스트)와 일치하는지 검사 */
export function matchesEventLine(line: string, ev: JournalSyncEvent): boolean {
  const markerMatch = line.match(MARKER_ID_RE)
  if (markerMatch) {
    return markerMatch[1] === ev.id
  }

  const evTime = extractTime(ev.timestamp)
  const titles = getCandidateTitles(ev)
  if (titles.length === 0) return false

  // 1. H2 장소 헤딩 (`## 1. 장소명 [09:15]` 또는 `## 장소명 [09:15]`)
  const headingMatch = line.trim().match(NEW_HEADING_RE)
  if (headingMatch) {
    const lineTitle = headingMatch[1]!.trim()
    const lineTime = headingMatch[2] || ''
    if (evTime && lineTime && evTime !== lineTime) return false
    return titles.includes(lineTitle)
  }

  // 2. 새 리스트 형식 (`- [09:20] **제목** ...` 또는 `- [09:20] [제목](url)`)
  const newListMatch = line.match(NEW_LIST_LINE_RE)
  if (newListMatch) {
    const lineTime = newListMatch[1]
    if (evTime && lineTime !== evTime) return false
    return titles.some(t => line.includes(`**${t}**`) || line.includes(`[${t}](`))
  }

  // 3. 레거시 자동 생성 리스트 형식 (`- **[HH:mm]** 📍 **장소명**`)
  if (!ANY_EVENT_MARKER_RE.test(line)) {
    const autoMatch = line.match(AUTO_BULLET_LINE_RE)
    if (autoMatch) {
      const lineTime = autoMatch[1]
      if (!evTime || lineTime !== evTime) return false
      return titles.some(t => line.includes(`**${t}**`) || line.includes(`[${t}](`))
    }
  }

  return false
}

/**
 * 사용자가 일기에서 장소 제목의 이름을 고쳤어도 그 장소로 알아보게, 고친 이름을 붙여 줌
 * - 일기에 반영한 장소만. 이름이 맞는 제목이 없고 같은 시각의 제목이 하나뿐일 때만 그 제목으로 봄
 * @param applied 그날 내 일기에 반영한 장소
 */
export function withEditedHeadings<T extends JournalSyncEvent>(content: string, events: T[], applied: JournalSyncEvent[]): T[] {
  const headings = (content || '').split('\n').filter(line => NEW_HEADING_RE.test(line.trim()) && !MARKER_ID_RE.test(line))
  const isFound = (ev: JournalSyncEvent) => (content || '').split('\n').some(line => matchesEventLine(line, ev))
  return events.map((ev) => {
    const time = extractTime(ev.timestamp)
    if (ev.category !== 'location' || !time || !applied.some(place => place.id === ev.id) || isFound(ev)) return ev
    const others = applied.filter(place => place.id !== ev.id)
    if (others.some(place => extractTime(place.timestamp) === time && !isFound(place))) return ev
    const candidates = headings
      .filter(line => !others.some(place => matchesEventLine(line, place)))
      .map(line => line.trim().match(NEW_HEADING_RE)!)
      .filter(match => match[2] === time)
    return candidates.length === 1 ? { ...ev, edited_title: candidates[0]![1]!.trim() } : ev
  })
}

/** 기록의 이름이나 시각이 바뀌었을 때 일기의 그 줄도 맞춤. 나중에 그 줄을 찾아 뺄 수 있어야 하기 때문. 없으면 그대로 */
export function renameEventLine(content: string, from: JournalSyncEvent, to: JournalSyncEvent): string {
  // 일기에서 고쳐 쓴 이름은 두고 시각만 맞춤
  from = withEditedHeadings(content, [from], [from])[0]!
  const isEdited = Boolean(from.edited_title)
  const oldTitles = isEdited ? [] : getCandidateTitles(from)
  const title = (to.custom_title || to.title || '').trim()
  const oldTime = extractTime(from.timestamp)
  const time = extractTime(to.timestamp)
  const lines = (content || '').split('\n')
  const idx = lines.findIndex(line => !MARKER_ID_RE.test(line) && matchesEventLine(line, from))
  if (idx < 0 || !title) return content
  let line = lines[idx]!
  if (oldTime && time) line = line.replace(`[${oldTime}]`, () => `[${time}]`)
  if (HEADING_LINE_RE.test(line.trim())) {
    const old = oldTitles.find(t => line.includes(t))
    if (old) line = line.replace(old, () => title)
  } else {
    for (const old of oldTitles) line = line.replace(`**${old}**`, () => `**${title}**`)
  }
  lines[idx] = line
  return lines.join('\n')
}

/** 일기 본문에 해당 이벤트가 이미 반영되어 있는지 확인 (ID 마커 없이도 중복 방지) */
export function hasEventInJournalContent(content: string, ev: JournalSyncEvent): boolean {
  if (!content) return false
  if (content.includes(getEventIdMarker(ev.id))) return true
  return content.split('\n').some(line => matchesEventLine(line, ev))
}

/**
 * 일기 본문에서 삭제/반영취소된 이벤트의 자동 반영 라인(H2 · 사진 MD · 리스트)만 안전하게 제거합니다.
 * - ID 마커가 있는 레거시 줄과 ID 마커 없는 새 H2/리스트 줄을 모두 안전하게 제거
 * - 장소 H2 제거 시 바로 아래의 연결 사진 마크다운(`![...](/api/photos/...)`)도 함께 제거
 * - 사용자가 직접 작성한 일반 문장은 절대 건드리지 않습니다.
 */
export function removeEventsFromJournalContent(content: string, events: JournalSyncEvent[]): string {
  if (!content || events.length === 0) return content || ''

  const eventIdSet = new Set(events.map(ev => ev.id).filter(Boolean))
  const lines = content.split('\n')

  // 지워지는 레거시 장소 줄 아래의 들여쓴 연결 기록은 한 단계 내어 쓰고,
  // 지워지는 H2 장소 줄 바로 아래의 사진 MD 줄은 함께 제거
  let outdentChildren = false
  let skipPhotosUnderRemovedHeading = false

  const filteredLines = lines.flatMap((line: string) => {
    const trimmed = line.trim()
    const isChild = CHILD_LINE_RE.test(line)
    if (!isChild) outdentChildren = false

    if (skipPhotosUnderRemovedHeading) {
      if (PHOTO_MD_LINE_RE.test(trimmed)) {
        return []
      }
      if (trimmed !== '') {
        skipPhotosUnderRemovedHeading = false
      }
    }

    const keep = shouldKeepLine(line)
    if (!keep) {
      if (HEADING_LINE_RE.test(trimmed)) {
        skipPhotosUnderRemovedHeading = true
      } else if (!isChild) {
        outdentChildren = true
      }
      return []
    }
    return [isChild && outdentChildren ? line.replace(CHILD_LINE_RE, '- ') : line]
  })

  function shouldKeepLine(line: string): boolean {
    const markerMatch = line.match(MARKER_ID_RE)
    if (markerMatch) {
      return !eventIdSet.has(markerMatch[1]!)
    }
    return !events.some(ev => matchesEventLine(line, ev))
  }

  // 예전 자동 반영 섹션 헤더 아래에 항목이 하나도 남지 않은 경우 빈 섹션 헤더 정리
  const cleanedLines: string[] = []
  for (let i = 0; i < filteredLines.length; i++) {
    const trimmed = filteredLines[i]!.trim()
    if (trimmed === AUTO_REFLECTED_SECTION_HEADER || trimmed === LEGACY_SECTION_HEADER) {
      let j = i + 1
      while (j < filteredLines.length && filteredLines[j]!.trim() === '') {
        j++
      }
      const nextLine = j < filteredLines.length ? filteredLines[j]!.trim() : ''
      if (!nextLine || HEADING_LINE_RE.test(nextLine)) {
        continue
      }
    }
    cleanedLines.push(filteredLines[i]!)
  }

  return cleanedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 장소 H2 와 사진 줄 바로 아래의 자동 리스트에 줄을 시간순으로 넣음 */
function insertUnderHeading(lines: string[], headingIdx: number, items: string[]): string[] {
  const isAutoListLine = (line: string | undefined) =>
    line !== undefined && /^\s*-\s+/.test(line) && (NEW_LIST_LINE_RE.test(line) || MARKER_ID_RE.test(line))
  const nextFilled = (from: number) => {
    let idx = from
    while (idx < lines.length && !lines[idx]!.trim()) idx++
    return idx
  }
  // H2 아래의 사진 MD 줄 뒤부터 리스트 영역 시작 (편집기가 저장한 본문은 사이에 빈 줄이 있음)
  let listStart = headingIdx + 1
  for (let i = nextFilled(listStart); i < lines.length && ANY_PHOTO_MD_LINE_RE.test(lines[i]!.trim()); i = nextFilled(i + 1)) {
    listStart = i + 1
  }
  if (isAutoListLine(lines[nextFilled(listStart)])) listStart = nextFilled(listStart)

  // 기존 자동 리스트 줄 범위 탐색 (`- [HH:mm] ...` 또는 ID 마커가 있는 리스트)
  let listEnd = listStart
  while (isAutoListLine(lines[listEnd])) listEnd++

  const listLines = [...lines.slice(listStart, listEnd), ...items.map(line => `- ${line.replace(/^\s*-\s+/, '')}`)]
    .sort((a, b) => (a.match(TIME_RE)?.[1] || '').localeCompare(b.match(TIME_RE)?.[1] || ''))
  return [...lines.slice(0, listStart), ...listLines, ...lines.slice(listEnd)]
}

/**
 * 장소를 반영할 때 거기 연결된 기록의 줄을 그 장소 아래에 넣음. 이미 있는 줄은 넣지 않음
 * - 같은 시각에 같은 사람이 보낸 문자처럼 제목과 시각이 같은 기록은 줄 수로 세어 모두 남김
 * - 본문에 장소 줄이 없으면(사용자가 지웠거나 예전 형식) 그대로 둠
 */
export function insertLinkedEventLines(content: string, place: JournalSyncEvent, items: JournalSyncEvent[]): string {
  const lines = (content || '').split('\n')
  const headingIdx = lines.findIndex(line => HEADING_LINE_RE.test(line.trim()) && matchesEventLine(line, place))
  if (headingIdx < 0) return content || ''

  const keyOf = (ev: JournalSyncEvent) => `${extractTime(ev.timestamp)} ${ev.custom_title || ev.title}`
  const seen = new Map<string, number>()
  const missing = items.filter((ev) => {
    const nth = (seen.get(keyOf(ev)) || 0) + 1
    seen.set(keyOf(ev), nth)
    return lines.filter(line => !HEADING_LINE_RE.test(line.trim()) && matchesEventLine(line, ev)).length < nth
  })
  if (missing.length === 0) return content || ''
  return insertUnderHeading(lines, headingIdx, missing.map(ev => formatJournalEventLine(ev).trimEnd().replace(/\s*\n\s*/g, ' '))).join('\n').trim()
}

const PHOTO_ONLY_LINE_RE = /^!\[[^\]]*\]\(\/api\/photos\/([^)\s]+)\)$/
/** 편집기가 저장하며 바꾸는 것(이스케이프 · 공백)을 빼고 비교 */
const normalizeLine = (line: string) => line.replace(/\\/g, '').replace(/\s+/g, ' ').trim().replace(/^[*+-] /, '- ')

/** 장소 제목 줄 번호. 없으면 -1 */
const findHeading = (lines: string[], place: JournalSyncEvent) =>
  lines.findIndex(line => HEADING_LINE_RE.test(line.trim()) && matchesEventLine(line, place))

/** 제목 바로 아래 사진 줄들의 번호 */
function photoLinesUnder(lines: string[], headingIdx: number): number[] {
  const found: number[] = []
  for (let i = headingIdx + 1; i < lines.length; i++) {
    const line = lines[i]!.trim()
    if (!line) continue
    if (!PHOTO_ONLY_LINE_RE.test(line)) break
    found.push(i)
  }
  return found
}

/**
 * 메시지를 장소에 붙이거나 뗀 뒤 일기의 그 줄을 맞춤
 * - 자동으로 넣은 그대로인 줄만 옮기거나 뺌. 사용자가 말을 덧붙인 줄은 그대로 둠
 * @param place 일기에 있는 장소. 없으면 줄을 뺌
 */
export function moveLinkedEventLine(content: string, item: JournalSyncEvent, place: JournalSyncEvent | null): string {
  const text = formatJournalEventLine(item).trimEnd().replace(/\s*\n\s*/g, ' ')
  const wanted = normalizeLine(text)
  let lines = (content || '').split('\n')
  const idx = lines.findIndex(line => normalizeLine(line) === wanted)
  if (idx < 0 && lines.some(line => normalizeLine(line).startsWith(wanted))) return content
  if (idx >= 0) lines = lines.filter((_, i) => i !== idx)
  const headingIdx = place ? findHeading(lines, place) : -1
  if (headingIdx >= 0) lines = insertUnderHeading(lines, headingIdx, [text])
  else if (idx < 0) return content
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * 사진을 장소에 붙이거나 뗀 뒤 일기의 사진 줄을 맞춤
 * - 장소 제목 바로 아래의 사진 줄만 빼거나 옮김. 사용자가 글 사이에 넣은 사진은 그대로 두고 또 넣지 않음
 * @param places 일기에 반영한 장소들
 * @param place 사진이 붙은 장소. 없으면 뺌
 */
export function movePlacePhotoLine(content: string, photo: JournalSyncPhoto, places: JournalSyncEvent[], place: JournalSyncEvent | null): string {
  let lines = (content || '').split('\n')
  const isThis = (idx: number) => lines[idx]!.trim().match(PHOTO_ONLY_LINE_RE)?.[1] === photo.id
  const headingIdx = place ? findHeading(lines, place) : -1
  if (headingIdx >= 0 && photoLinesUnder(lines, headingIdx).some(isThis)) return content

  const old = places.flatMap((p) => {
    const at = findHeading(lines, p)
    return at < 0 ? [] : photoLinesUnder(lines, at).filter(isThis)
  })
  if (old.length > 0) lines = lines.filter((_, i) => !old.includes(i))

  const at = place ? findHeading(lines, place) : -1
  if (at >= 0 && !lines.some(line => line.includes(`/api/photos/${photo.id})`))) {
    const insertAt = (photoLinesUnder(lines, at).at(-1) ?? at) + 1
    const next = lines[insertAt]?.trim()
    const line = `![${escapeMdAlt(photo.alt || place!.edited_title || place!.custom_title || place!.title || 'photo')}](/api/photos/${photo.id})`
    // 바로 아래가 글이면 사진과 한 문단이 되지 않게 띄움
    lines.splice(insertAt, 0, line, ...(next && !/^[-*+]\s/.test(next) ? [''] : []))
  } else if (old.length === 0) {
    return content
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * 장소(방문 노드)에 연결된 메시지·카드내역·메모 리스트 줄을 그 장소 아래로 모은다.
 * - 새 형식(장소가 `## ...` H2 헤딩): H2(+사진 MD 줄) 바로 아래에 `- ...` 리스트로 시간순 배치
 * - 레거시 형식(장소가 `- ...` 리스트): 기존처럼 `  - ...` 들여쓴 하위 항목으로 배치
 * - eventMap 이 주어지면 ID 마커가 없는 줄도 제목+시간으로 매칭
 */
export function nestLinkedEventLines(
  content: string,
  itemToNode: Map<string, string>,
  eventMap?: Map<string, JournalSyncEvent>
): string {
  if (!content || itemToNode.size === 0) return content || ''
  let lines = content.split('\n')
  const markerOf = (line: string) => line.match(MARKER_ID_RE)?.[1] || null

  const findItemIdx = (id: string) => {
    const byMarker = lines.findIndex(line => markerOf(line) === id)
    if (byMarker >= 0) return byMarker
    const ev = eventMap?.get(id)
    if (!ev) return -1
    return lines.findIndex(line => !HEADING_LINE_RE.test(line.trim()) && matchesEventLine(line, ev))
  }

  const findNodeIdx = (nodeId: string) => {
    const byMarker = lines.findIndex(line => markerOf(line) === nodeId && !CHILD_LINE_RE.test(line) && !ANY_PHOTO_MD_LINE_RE.test(line.trim()))
    if (byMarker >= 0) return byMarker
    const ev = eventMap?.get(nodeId)
    if (!ev) return -1
    return lines.findIndex(line => !CHILD_LINE_RE.test(line) && !ANY_PHOTO_MD_LINE_RE.test(line.trim()) && matchesEventLine(line, ev))
  }

  for (const [itemId, nodeId] of itemToNode) {
    const itemIdx = findItemIdx(itemId)
    const nodeIdx = findNodeIdx(nodeId)
    if (itemIdx < 0 || nodeIdx < 0 || itemIdx === nodeIdx) continue

    const isHeadingNode = HEADING_LINE_RE.test(lines[nodeIdx]!.trim())

    if (isHeadingNode) {
      const item = lines[itemIdx]!
      lines = lines.filter((_, idx) => idx !== itemIdx)
      const parentIdx = findNodeIdx(nodeId)
      if (parentIdx >= 0) lines = insertUnderHeading(lines, parentIdx, [item])
      continue
    }

    // 레거시 리스트형 장소 노드 호환
    if (CHILD_LINE_RE.test(lines[itemIdx]!)) {
      let parent = itemIdx - 1
      while (parent >= 0 && CHILD_LINE_RE.test(lines[parent]!)) parent--
      if (parent === nodeIdx) continue
    }

    const childLine = `  - ${lines[itemIdx]!.replace(/^\s*-\s+/, '')}`
    lines = lines.filter((_, idx) => idx !== itemIdx)
    const parentIdx = findNodeIdx(nodeId)
    let end = parentIdx + 1
    while (end < lines.length && CHILD_LINE_RE.test(lines[end]!)) end++

    const children = [...lines.slice(parentIdx + 1, end), childLine]
      .sort((a, b) => (a.match(TIME_RE)?.[1] || '').localeCompare(b.match(TIME_RE)?.[1] || ''))
    lines = [...lines.slice(0, parentIdx + 1), ...children, ...lines.slice(end)]
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

// 자동 반영된 레거시 장소 줄의 `(상세 주소)` 부분 (`- **[HH:mm]** 📍 **이름** (주소) <!-- id:... -->`)
const LOCATION_ADDRESS_RE = /^(\s*-\s+\*\*\[\d{2}:\d{2}\]\*\*\s+📍\s+\*\*.+?\*\*)\s+\(.*\)\s+(<!--\s*id:[^\s>]+\s*-->)\s*$/

/** 예전에 주소까지 넣어 반영한 장소 줄에서 주소만 뺌 (ID 마커가 있는 자동 반영 줄만, 사용자 문장은 그대로) */
export function stripLocationAddresses(content: string): string {
  if (!content) return content || ''
  return content
    .split('\n')
    .map(line => line.replace(LOCATION_ADDRESS_RE, '$1 $2'))
    .join('\n')
}

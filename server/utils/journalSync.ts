export const AUTO_REFLECTED_SECTION_HEADER = '### 📌 활동 기록에서 반영된 항목'

export interface JournalSyncEvent {
  id: string
  timestamp?: string | null
  source?: string | null
  category?: string | null
  title?: string | null
  custom_title?: string | null
  description?: string | null
  amount?: number | null
}

export function getEventIdMarker(eventId: string): string {
  return `<!-- id:${eventId} -->`
}

export function formatJournalEventLine(ev: JournalSyncEvent): string {
  const ts = ev.timestamp || ''
  const time = ts.includes('T') ? ts.split('T')[1].substring(0, 5) : ''
  const timeBadge = time ? `**[${time}]** ` : ''
  const displayTitle = (ev.custom_title || ev.title || '').trim()
  const marker = getEventIdMarker(ev.id)

  // AI 대화는 본문(하루치 대화 전체일 수 있음) 대신 제목 + 원본 대화 주소 한 줄
  if (ev.category?.startsWith('ai-')) {
    const url = (ev.description || '').match(/https?:\/\/[^\s<>"')]+/)?.[0]
    return `- ${timeBadge}🤖 ${url ? `[${displayTitle}](${url})` : `**${displayTitle}**`} ${marker}\n`
  }
  if (ev.category === 'browse' || ev.source === 'chrome') {
    return `- ${timeBadge}🌐 [${displayTitle}](${ev.description || ''}) ${marker}\n`
  }
  if (ev.category === 'location') {
    // 장소는 이름만 (상세 주소는 일기에 넣지 않음)
    return `- ${timeBadge}📍 **${displayTitle}** ${marker}\n`
  }
  if (ev.amount) {
    return `- ${timeBadge}💳 **${displayTitle}** (${ev.amount.toLocaleString()}원) ${marker}\n`
  }
  if (ev.source === 'whatsapp' || ev.source === 'memo') {
    return `- ${timeBadge}💬 **${displayTitle}**${ev.description ? ` (${ev.description})` : ''} ${marker}\n`
  }
  return `- ${timeBadge}• **${displayTitle}**${ev.description ? ` (${ev.description})` : ''} ${marker}\n`
}

export function appendEventLinesToJournalContent(content: string, addedLines: string): string {
  if (!addedLines) return (content || '').trim()
  const base = (content || '').trimEnd()

  if (!base) {
    return `${AUTO_REFLECTED_SECTION_HEADER}\n${addedLines}`.trim()
  }
  if (!base.includes(AUTO_REFLECTED_SECTION_HEADER)) {
    return `${base}\n\n${AUTO_REFLECTED_SECTION_HEADER}\n${addedLines}`.trim()
  }
  return `${base}\n${addedLines}`.trim()
}

const ANY_EVENT_MARKER_RE = /<!--\s*id:[^\s>]+\s*-->/
const CHILD_LINE_RE = /^[ \t]+-\s+/
const AUTO_BULLET_LINE_RE = /^\s*-\s+\*\*\[(\d{2}:\d{2})\]\*\*\s+(?:📍|🌐|💳|💬|🤖|•)\s+/

/**
 * 일기 본문에서 삭제/반영취소된 이벤트의 자동 반영 라인만 안전하게 제거합니다.
 * - 최우선: `<!-- id:${ev.id} -->` 마커가 포함된 줄 제거
 * - 레거시 호환: ID 마커가 도입되기 전에 자동 생성된 `- **[HH:mm]** 📍 **장소명**` 형식의 줄만 정밀 매칭 제거
 * - 사용자가 직접 작성한 일반 문장은 절대 건드리지 않습니다.
 */
export function removeEventsFromJournalContent(content: string, events: JournalSyncEvent[]): string {
  if (!content || events.length === 0) return content || ''

  const eventIdSet = new Set(events.map(ev => ev.id).filter(Boolean))
  const legacyTargets = events.map((ev) => {
    const ts = ev.timestamp || ''
    const evTime = ts.includes('T') ? ts.split('T')[1].substring(0, 5) : ''
    const titles = Array.from(
      new Set([ev.custom_title, ev.title].map(t => (t || '').trim()).filter(Boolean))
    )
    return { evTime, titles }
  })

  const lines = content.split('\n')
  // 지워지는 장소 줄 아래의 연결 기록(들여쓴 줄)은 지우지 않고 한 단계 내어 쓴다
  let outdentChildren = false
  const filteredLines = lines.flatMap((line: string) => {
    const isChild = CHILD_LINE_RE.test(line)
    if (!isChild) outdentChildren = false
    const keep = shouldKeepLine(line)
    if (!keep) {
      if (!isChild) outdentChildren = true
      return []
    }
    return [isChild && outdentChildren ? line.replace(CHILD_LINE_RE, '- ') : line]
  })

  function shouldKeepLine(line: string): boolean {
    // 1. 명시적 ID 마커가 있는 경우, 해당 ID와 정확히 일치할 때만 제거
    const markerMatch = line.match(/<!--\s*id:([^\s>]+)\s*-->/)
    if (markerMatch) {
      return !eventIdSet.has(markerMatch[1])
    }

    // 2. ID 마커가 없는 레거시 자동 생성 라인 형식(`- **[HH:mm]** 📍 ...`)인 경우에만 시간+정확한 제목 토큰 일치 시 제거
    if (!ANY_EVENT_MARKER_RE.test(line)) {
      const autoMatch = line.match(AUTO_BULLET_LINE_RE)
      if (autoMatch) {
        const lineTime = autoMatch[1]
        for (const target of legacyTargets) {
          if (!target.evTime || target.evTime !== lineTime) continue
          const matchedTitle = target.titles.some(
            t => line.includes(`**${t}**`) || line.includes(`[${t}](`)
          )
          if (matchedTitle) return false
        }
      }
    }

    return true
  }

  // 자동 반영 섹션 아래에 항목이 하나도 남지 않은 경우 빈 섹션 헤더 정리
  const cleanedLines: string[] = []
  for (let i = 0; i < filteredLines.length; i++) {
    const trimmed = filteredLines[i].trim()
    if (trimmed === AUTO_REFLECTED_SECTION_HEADER) {
      let j = i + 1
      while (j < filteredLines.length && filteredLines[j].trim() === '') {
        j++
      }
      const nextLine = j < filteredLines.length ? filteredLines[j].trim() : ''
      // 섹션 아래가 문서 끝이거나 곧바로 다른 마크다운 헤딩이면 빈 자동 섹션 헤더 제거
      if (!nextLine || /^#{1,6}\s+/.test(nextLine)) {
        continue
      }
    }
    cleanedLines.push(filteredLines[i])
  }

  return cleanedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

const MARKER_ID_RE = /<!--\s*id:([^\s>]+)\s*-->/
const TIME_BADGE_RE = /\*\*\[(\d{2}:\d{2})\]\*\*/

/**
 * 장소(방문 노드)에 연결된 메시지·카드내역·메모 줄을 그 장소 줄 아래 들여쓴 하위 항목으로 모은다
 * - itemToNode: 기록 ID → 일기에 표시되는 장소 노드 ID
 * - 장소 줄이 본문에 없으면 그대로 둠 (장소를 나중에 반영하면 그때 모임)
 * - 사용자가 직접 쓴 줄은 건드리지 않음 · 여러 번 실행해도 결과가 같음
 */
export function nestLinkedEventLines(content: string, itemToNode: Map<string, string>): string {
  if (!content || itemToNode.size === 0) return content || ''
  let lines = content.split('\n')
  const markerOf = (line: string) => line.match(MARKER_ID_RE)?.[1] || null

  for (const [itemId, nodeId] of itemToNode) {
    const itemIdx = lines.findIndex(line => markerOf(line) === itemId)
    const nodeIdx = lines.findIndex(line => markerOf(line) === nodeId && !CHILD_LINE_RE.test(line))
    if (itemIdx < 0 || nodeIdx < 0 || itemIdx === nodeIdx) continue

    // 이미 그 장소의 하위 항목이면 건너뜀
    if (CHILD_LINE_RE.test(lines[itemIdx]!)) {
      let parent = itemIdx - 1
      while (parent >= 0 && CHILD_LINE_RE.test(lines[parent]!)) parent--
      if (parent === nodeIdx) continue
    }

    const childLine = `  - ${lines[itemIdx]!.replace(/^\s*-\s+/, '')}`
    lines = lines.filter((_, idx) => idx !== itemIdx)
    const parentIdx = lines.findIndex(line => markerOf(line) === nodeId && !CHILD_LINE_RE.test(line))
    let end = parentIdx + 1
    while (end < lines.length && CHILD_LINE_RE.test(lines[end]!)) end++

    // 하위 항목은 시간순
    const children = [...lines.slice(parentIdx + 1, end), childLine]
      .sort((a, b) => (a.match(TIME_BADGE_RE)?.[1] || '').localeCompare(b.match(TIME_BADGE_RE)?.[1] || ''))
    lines = [...lines.slice(0, parentIdx + 1), ...children, ...lines.slice(end)]
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

// 자동 반영된 장소 줄의 `(상세 주소)` 부분 (`- **[HH:mm]** 📍 **이름** (주소) <!-- id:... -->`)
const LOCATION_ADDRESS_RE = /^(\s*-\s+\*\*\[\d{2}:\d{2}\]\*\*\s+📍\s+\*\*.+?\*\*)\s+\(.*\)\s+(<!--\s*id:[^\s>]+\s*-->)\s*$/

/** 예전에 주소까지 넣어 반영한 장소 줄에서 주소만 뺌 (ID 마커가 있는 자동 반영 줄만, 사용자 문장은 그대로) */
export function stripLocationAddresses(content: string): string {
  if (!content) return content || ''
  return content
    .split('\n')
    .map(line => line.replace(LOCATION_ADDRESS_RE, '$1 $2'))
    .join('\n')
}

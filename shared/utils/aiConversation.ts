// AI 기록 본문을 질문 · 답변으로 나눔 (활동 > AI 오른쪽 상세)
// - 내보내기로 가져온 글: 한 줄짜리 [Q] · [A] 표시로 나눔 (shared/utils/aiExport.ts)
// - 대화를 통째로 복사한 글: 줄 맨 앞의 "You said:" · "ChatGPT said:" · "나의 말:" · "질문:" 같은 표시로 나눔
// - 표시가 없는 글(앱 공유는 보통 답변만 옴): 본문 전체를 답변으로, 사용자가 적은 제목을 질문으로
// - 주소는 본문에서 빼서 따로 모음 (원본 대화 열기)

export type AiTurnRole = 'question' | 'answer'

export interface AiTurn {
  role: AiTurnRole
  text: string
}

export interface AiConversation {
  turns: AiTurn[]
  links: string[]
  /** 질문을 본문 표시나 제목에서 찾았는지 */
  hasQuestion: boolean
}

const URL_RE = /https?:\/\/[^\s<>"']+/g
const STRICT_MARKER_RE = /^\[[QA]\][ \t]*$/m

const TURN_MARKERS: { role: AiTurnRole, re: RegExp }[] = [
  { role: 'question', re: /^\s*(you said|나의 말|내 질문|질문|사용자|user|q)\s*[:：]\s*/i },
  { role: 'answer', re: /^\s*(chatgpt said|claude said|gemini said|chatgpt의 말|claude의 말|gemini의 말|답변|assistant|chatgpt|claude|gemini|a)\s*[:：]\s*/i }
]

function markerOf(line: string): { role: AiTurnRole, rest: string } | null {
  for (const marker of TURN_MARKERS) {
    const m = line.match(marker.re)
    if (m) return { role: marker.role, rest: line.slice(m[0].length) }
  }
  return null
}

/** 제목이 본문 첫 줄을 잘라 자동으로 만든 것인지 (공유 저장 시 sharedTitleFrom) */
function isAutoTitle(title: string, body: string): boolean {
  const head = title.replace(/…$/, '').trim()
  const firstLine = body.split('\n').map(l => l.trim()).find(Boolean) || ''
  return Boolean(head) && firstLine.startsWith(head)
}

export function parseAiConversation(input: {
  title?: string | null
  customTitle?: string | null
  description?: string | null
}): AiConversation {
  const raw = input.description || ''

  // 0) 내보내기로 가져온 기록: 한 줄짜리 [Q] / [A] 표시로만 나눔 (답변 안의 "A:" 같은 줄에 흔들리지 않게)
  //    원본 주소는 첫 표시 앞부분에만 있음 → 대화 안의 주소는 본문에 그대로 둠
  if (STRICT_MARKER_RE.test(raw)) {
    const firstMarker = raw.search(STRICT_MARKER_RE)
    const head = raw.slice(0, firstMarker)
    const strictTurns: AiTurn[] = []
    for (const part of raw.slice(firstMarker).split(/^(\[[QA]\])[ \t]*$/m)) {
      if (part === '[Q]' || part === '[A]') {
        strictTurns.push({ role: part === '[Q]' ? 'question' : 'answer', text: '' })
      } else if (strictTurns.length) {
        strictTurns[strictTurns.length - 1]!.text += part
      }
    }
    const cleaned = strictTurns
      .map(turn => ({ ...turn, text: turn.text.trim() }))
      .filter(turn => turn.text)
    return {
      turns: cleaned,
      links: Array.from(new Set(head.match(URL_RE) || [])),
      hasQuestion: cleaned.some(turn => turn.role === 'question')
    }
  }

  const links = Array.from(new Set(raw.match(URL_RE) || []))
  const body = raw.replace(URL_RE, '').replace(/\n{3,}/g, '\n\n').trim()

  // 1) 줄 맨 앞 표시로 나누기
  const turns: AiTurn[] = []
  let current: AiTurn | null = null
  let markerCount = 0
  for (const line of body.split('\n')) {
    const marker = markerOf(line)
    if (marker) {
      markerCount++
      if (current?.text.trim()) turns.push({ ...current, text: current.text.trim() })
      current = { role: marker.role, text: marker.rest }
    } else if (current) {
      current.text += `\n${line}`
    } else {
      current = { role: 'answer', text: line }
    }
  }
  if (current?.text.trim()) turns.push({ ...current, text: current.text.trim() })

  if (markerCount > 0 && turns.some(turn => turn.role === 'question')) {
    return { turns, links, hasQuestion: true }
  }

  // 2) 표시가 없으면 본문 = 답변, 사용자가 적은 제목 = 질문
  const title = (input.customTitle || input.title || '').trim()
  const answer: AiTurn[] = body ? [{ role: 'answer', text: body }] : []
  if (title && !isAutoTitle(title, body) && !/https?:\/\//.test(title)) {
    return { turns: [{ role: 'question', text: title }, ...answer], links, hasQuestion: true }
  }
  return { turns: answer, links, hasQuestion: false }
}

/** 목록 한 줄 미리보기: 주소 · [Q]/[A] 표시를 빼고 첫 질문(없으면 첫 답변) */
export function aiPreviewText(description?: string | null): string {
  const { turns } = parseAiConversation({ description })
  const first = turns.find(turn => turn.role === 'question') ?? turns[0]
  return (first?.text || '').replace(/\s+/g, ' ').trim()
}

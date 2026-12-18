// Claude · ChatGPT 대화 내보내기(JSON) → 활동 기록(대화 × 날짜 하나당 기록 하나)
// - Claude: claude.ai 설정 > 개인정보 > 데이터 내보내기 → conversations*.zip 안의 JSON (chat_messages)
// - ChatGPT: 설정 > 데이터 제어 > 데이터 내보내기 → zip 안의 conversations.json (mapping 트리)
// - 본문은 [Q] / [A] 표시 줄로 질문 · 답변을 나눠 저장 (shared/utils/aiConversation.ts 가 읽음)

import { toKstLocalIso } from './date.ts'

export type AiExportService = 'claude' | 'chatgpt'

export interface AiExportRecord {
  /** 같은 대화 · 같은 날짜면 같은 값 (다시 가져오면 갱신) */
  key: string
  service: AiExportService
  conversationId: string
  date: string
  timestamp: string
  title: string
  description: string
  url: string
  questionCount: number
  answerCount: number
}

interface ExportMessage {
  role: 'question' | 'answer'
  text: string
  /** Unix ms */
  at: number
}

interface ExportConversation {
  service: AiExportService
  id: string
  title: string
  url: string
  /** 메시지에 시각이 없을 때 쓰는 대화 시작 시각 (Unix ms) */
  createdAt: number
  messages: ExportMessage[]
}

export const AI_EXPORT_MARKERS = { question: '[Q]', answer: '[A]' } as const
/** 기록 하나의 본문 최대 길이 (서버 검증과 맞춤) */
export const AI_EXPORT_MAX_DESCRIPTION = 200_000
const TITLE_MAX = 300

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function toMs(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v
  if (typeof v === 'string' && v) {
    const ms = Date.parse(v)
    return Number.isNaN(ms) ? 0 : ms
  }
  return 0
}

// ── Claude ─────────────────────────────────────────

/** 내보내기에서 그림 · 아티팩트 같은 블록 대신 들어가는 안내 코드 블록 */
const UNSUPPORTED_BLOCK_RE = /```[^\n]*\n\s*This block is not supported on your current device yet\.?\s*\n```/g

function claudeMessageText(message: Obj): string {
  // content 블록 중 text 만 (thinking · tool_use · tool_result 는 대화 본문이 아님)
  // 검색 · 도구를 쓴 답변은 도구 사이사이 글("더 찾아보겠습니다" 등)이 끼므로 마지막 도구 뒤의 글(최종 답)만
  const blocks = (Array.isArray(message.content) ? message.content : []).filter(isObj)
  const lastTool = blocks.map(block => String(block.type)).findLastIndex(type => type === 'tool_use' || type === 'tool_result')
  const finalBlocks = lastTool >= 0 && blocks.slice(lastTool + 1).some(block => block.type === 'text' && str(block.text).trim())
    ? blocks.slice(lastTool + 1)
    : blocks
  const texts = finalBlocks
    .filter(block => block.type === 'text')
    .map(block => str(block.text).trim())
    .filter(Boolean)
  const text = (texts.length ? texts.join('\n\n') : str(message.text))
    .replace(UNSUPPORTED_BLOCK_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  // 붙인 파일 이름은 질문 맥락이라 남김 (내용은 너무 길어 제외)
  const files = (Array.isArray(message.attachments) ? message.attachments : [])
    .concat(Array.isArray(message.files) ? message.files : [])
    .filter(isObj)
    .map(file => str(file.file_name))
    .filter(Boolean)
  return files.length ? `${text}${text ? '\n\n' : ''}📎 ${Array.from(new Set(files)).join(', ')}` : text
}

function parseClaudeConversation(raw: Obj): ExportConversation | null {
  const id = str(raw.uuid)
  if (!id || !Array.isArray(raw.chat_messages)) return null
  const messages: ExportMessage[] = []
  for (const m of raw.chat_messages.filter(isObj)) {
    const role = m.sender === 'human' ? 'question' : m.sender === 'assistant' ? 'answer' : null
    const text = claudeMessageText(m)
    if (role && text) messages.push({ role, text, at: toMs(m.created_at) })
  }
  return {
    service: 'claude',
    id,
    title: str(raw.name).trim(),
    url: `https://claude.ai/chat/${id}`,
    createdAt: toMs(raw.created_at),
    messages
  }
}

// ── ChatGPT ────────────────────────────────────────

function chatgptMessageText(message: Obj): string {
  const content = isObj(message.content) ? message.content : {}
  const parts = Array.isArray(content.parts) ? content.parts : []
  const texts = parts.map(part => (typeof part === 'string' ? part : str(isObj(part) ? part.text : ''))).map(t => t.trim()).filter(Boolean)
  if (texts.length) return texts.join('\n\n')
  return str(content.text).trim()
}

function parseChatgptConversation(raw: Obj): ExportConversation | null {
  const id = str(raw.conversation_id) || str(raw.id)
  const mapping = isObj(raw.mapping) ? raw.mapping : null
  if (!id || !mapping) return null

  // 화면에 보이던 갈래: current_node 에서 부모를 따라 올라간 뒤 뒤집기 (수정 · 다시 생성한 갈래는 제외)
  const chain: Obj[] = []
  const seen = new Set<string>()
  let nodeId = str(raw.current_node)
  while (nodeId && !seen.has(nodeId) && isObj(mapping[nodeId])) {
    seen.add(nodeId)
    const node = mapping[nodeId] as Obj
    chain.push(node)
    nodeId = str(node.parent)
  }
  const nodes = chain.length
    ? chain.reverse()
    : Object.values(mapping).filter(isObj).sort((a, b) => toMs(isObj(a.message) ? a.message.create_time : 0) - toMs(isObj(b.message) ? b.message.create_time : 0))

  const messages: ExportMessage[] = []
  for (const node of nodes) {
    const m = isObj(node.message) ? node.message : null
    if (!m) continue
    const metadata = isObj(m.metadata) ? m.metadata : {}
    if (metadata.is_visually_hidden_from_conversation) continue
    const author = isObj(m.author) ? m.author : {}
    const role = author.role === 'user' ? 'question' : author.role === 'assistant' ? 'answer' : null
    const contentType = isObj(m.content) ? str(m.content.content_type) : ''
    // 답변 중 코드 실행 · 검색 같은 도구 호출 내용은 빼고 글만
    if (!role || (role === 'answer' && contentType && !['text', 'multimodal_text'].includes(contentType))) continue
    const text = chatgptMessageText(m)
    if (text) messages.push({ role, text, at: toMs(m.create_time) })
  }
  return {
    service: 'chatgpt',
    id,
    title: str(raw.title).trim(),
    url: `https://chatgpt.com/c/${id}`,
    createdAt: toMs(raw.create_time),
    messages
  }
}

// ── 공통 ───────────────────────────────────────────

/** JSON 하나(배열 · 대화 하나 · { conversations: [...] })에서 대화 목록 추출. 모르는 형식이면 빈 배열 */
export function parseAiExportJson(json: unknown): ExportConversation[] {
  const list: unknown[] = Array.isArray(json)
    ? json
    : isObj(json) && Array.isArray(json.conversations)
      ? json.conversations
      : [json]
  const result: ExportConversation[] = []
  for (const raw of list) {
    if (!isObj(raw)) continue
    const conversation = Array.isArray(raw.chat_messages)
      ? parseClaudeConversation(raw)
      : isObj(raw.mapping)
        ? parseChatgptConversation(raw)
        : null
    if (conversation && conversation.messages.length) result.push(conversation)
  }
  return result
}

function buildDescription(url: string, messages: ExportMessage[]): string {
  const body = messages
    .map(m => `${m.role === 'question' ? AI_EXPORT_MARKERS.question : AI_EXPORT_MARKERS.answer}\n${m.text}`)
    .join('\n\n')
  const full = `${url}\n\n${body}`
  return full.length > AI_EXPORT_MAX_DESCRIPTION ? `${full.slice(0, AI_EXPORT_MAX_DESCRIPTION - 1)}…` : full
}

function titleOf(conversation: ExportConversation, messages: ExportMessage[]): string {
  const fallback = messages.find(m => m.role === 'question')?.text.split('\n').find(l => l.trim())?.trim() || ''
  const title = conversation.title || fallback || conversation.id
  return title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1)}…` : title
}

/** 대화 목록 → 기록 (대화마다 메시지를 KST 날짜별로 묶음) */
export function toAiExportRecords(conversations: ExportConversation[]): AiExportRecord[] {
  const records = new Map<string, AiExportRecord>()
  for (const conversation of conversations) {
    const byDate = new Map<string, ExportMessage[]>()
    let lastAt = conversation.createdAt
    for (const message of conversation.messages) {
      // 시각이 없는 메시지는 바로 앞 메시지(없으면 대화 시작) 날짜에 붙임
      const at = message.at || lastAt
      if (!at) continue
      lastAt = at
      const date = toKstLocalIso(at).slice(0, 10)
      const bucket = byDate.get(date) ?? []
      bucket.push({ ...message, at })
      byDate.set(date, bucket)
    }
    for (const [date, messages] of byDate) {
      const key = `${conversation.service}:${conversation.id}:${date}`
      records.set(key, {
        key,
        service: conversation.service,
        conversationId: conversation.id,
        date,
        timestamp: toKstLocalIso(messages[0]!.at),
        title: titleOf(conversation, messages),
        description: buildDescription(conversation.url, messages),
        url: conversation.url,
        questionCount: messages.filter(m => m.role === 'question').length,
        answerCount: messages.filter(m => m.role === 'answer').length
      })
    }
  }
  return Array.from(records.values()).sort((a, b) => a.timestamp.localeCompare(b.timestamp))
}

/**
 * 보낼 묶음 나누기: 요청 본문이 너무 커지지 않게 (Vercel 4.5MB 제한)
 * - 한글은 UTF-8 로 3바이트 · JSON 이스케이프도 붙으므로 글자 수 900k ≒ 최대 3MB 안팎
 */
export function chunkAiExportRecords(records: AiExportRecord[], maxChars = 900_000, maxCount = 200): AiExportRecord[][] {
  const chunks: AiExportRecord[][] = []
  let current: AiExportRecord[] = []
  let size = 0
  for (const record of records) {
    const recordSize = record.description.length + record.title.length + 200
    if (current.length && (size + recordSize > maxChars || current.length >= maxCount)) {
      chunks.push(current)
      current = []
      size = 0
    }
    current.push(record)
    size += recordSize
  }
  if (current.length) chunks.push(current)
  return chunks
}

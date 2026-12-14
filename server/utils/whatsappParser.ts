import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

function formatKstFromEpochMs(ms: number): { dateStr: string, localIso: string } {
  const kst = new Date(ms + 9 * 60 * 60 * 1000)
  const y = kst.getUTCFullYear()
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0')
  const d = String(kst.getUTCDate()).padStart(2, '0')
  const hh = String(kst.getUTCHours()).padStart(2, '0')
  const mm = String(kst.getUTCMinutes()).padStart(2, '0')
  const ss = String(kst.getUTCSeconds()).padStart(2, '0')
  return {
    dateStr: `${y}-${m}-${d}`,
    localIso: `${y}-${m}-${d}T${hh}:${mm}:${ss}`
  }
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export interface NormalizedWhatsAppMessage {
  wamid: string
  eventId: string
  from: string
  senderName: string
  timestamp: string
  dateStr: string
  type: 'text' | 'location' | 'image' | 'other'
  text: string
  location?: {
    lat: number
    lng: number
    name: string
    address: string
  }
  image?: {
    mediaId: string
    mimeType: string
    caption: string
  }
}

export interface ClassifiedWhatsAppText {
  kind: 'expense' | 'memo'
  title: string
  description: string
  cleanText: string
}

/**
 * 전화번호 숫자만 추출 정규화 (예: "+82 10-1234-5678" -> "821012345678")
 */
export function normalizeWhatsAppPhone(raw?: string | null): string {
  return String(raw || '').replace(/\D+/g, '')
}

/**
 * 쉼표/줄바꿈 구분 허용 전화번호 목록 파싱
 */
export function parseWhatsAppAllowedNumbers(raw?: string | null): Set<string> {
  const result = new Set<string>()
  if (!raw) return result
  for (const part of raw.split(/[\n,;]+/)) {
    const num = normalizeWhatsAppPhone(part)
    if (num) result.add(num)
  }
  return result
}

/**
 * 전화번호 -> 사용자 식별자(이메일 또는 user.id) 매핑 파싱
 * 형식: "821012345678:user@gmail.com,821098765432:other@gmail.com"
 */
export function parseWhatsAppUserMap(raw?: string | null): Map<string, string> {
  const map = new Map<string, string>()
  if (!raw) return map
  for (const entry of raw.split(/[\n,;]+/)) {
    const trimmed = entry.trim()
    if (!trimmed) continue
    const sepIdx = trimmed.indexOf(':')
    const eqIdx = trimmed.indexOf('=')
    const idx = sepIdx > 0 ? sepIdx : eqIdx
    if (idx <= 0) continue
    const phone = normalizeWhatsAppPhone(trimmed.slice(0, idx))
    const userRef = trimmed.slice(idx + 1).trim()
    if (phone && userRef) {
      map.set(phone, userRef)
    }
  }
  return map
}

/**
 * Meta WhatsApp Cloud API X-Hub-Signature-256 HMAC-SHA256 서명 검증
 */
export function verifyWhatsAppSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined | null,
  appSecret: string
): boolean {
  if (!appSecret || !signatureHeader) return false
  const trimmedSig = signatureHeader.trim()
  if (!trimmedSig.startsWith('sha256=')) return false

  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`
  return safeEqualStrings(trimmedSig, expected)
}

/**
 * WhatsApp 메시지 ID(wamid)로부터 결정적 타임라인 이벤트 ID 생성 (재전송 중복 방지)
 */
export function buildWhatsAppEventId(wamid: string): string {
  const digest = createHash('sha256').update(`whatsapp:${wamid}`).digest('hex').slice(0, 24)
  return `wa_${digest}`
}

interface WhatsAppWebhookPayload {
  entry?: {
    changes?: {
      field?: string
      value?: {
        contacts?: { wa_id?: string, profile?: { name?: string } }[]
        messages?: {
          id?: string
          from?: string
          timestamp?: string | number
          type?: string
          text?: { body?: string }
          location?: { latitude?: number | string, longitude?: number | string, name?: string, address?: string }
          image?: { id?: string, mime_type?: string, caption?: string }
        }[]
      }
    }[]
  }[]
}

/**
 * Meta WhatsApp Cloud API Webhook JSON 페이로드에서 수신 메시지 목록 추출
 */
export function extractWhatsAppMessages(payload: unknown): NormalizedWhatsAppMessage[] {
  if (!payload || typeof payload !== 'object') return []
  const root = payload as WhatsAppWebhookPayload
  const entries = Array.isArray(root.entry) ? root.entry : []
  const messages: NormalizedWhatsAppMessage[] = []

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : []
    for (const change of changes) {
      if (change?.field && change.field !== 'messages') continue
      const value = change?.value
      if (!value || !Array.isArray(value.messages)) continue

      const contactMap = new Map<string, string>()
      if (Array.isArray(value.contacts)) {
        for (const c of value.contacts) {
          const waId = normalizeWhatsAppPhone(c?.wa_id)
          const name = typeof c?.profile?.name === 'string' ? c.profile.name.trim() : ''
          if (waId && name) contactMap.set(waId, name)
        }
      }

      for (const msg of value.messages) {
        if (!msg || typeof msg !== 'object') continue
        const wamid = typeof msg.id === 'string' && msg.id.trim() ? msg.id.trim() : ''
        if (!wamid) continue

        const from = normalizeWhatsAppPhone(msg.from)
        const senderName = contactMap.get(from) || from || 'WhatsApp'

        const unixSec = Number(msg.timestamp)
        const ms = Number.isFinite(unixSec) && unixSec > 0 ? unixSec * 1000 : Date.now()
        const kst = formatKstFromEpochMs(ms)

        const rawType = String(msg.type || 'other').toLowerCase()
        if (rawType === 'text') {
          const text = typeof msg.text?.body === 'string' ? msg.text.body.trim() : ''
          if (!text) continue
          messages.push({
            wamid,
            eventId: buildWhatsAppEventId(wamid),
            from,
            senderName,
            timestamp: kst.localIso,
            dateStr: kst.dateStr,
            type: 'text',
            text
          })
        } else if (rawType === 'location') {
          const lat = Number(msg.location?.latitude)
          const lng = Number(msg.location?.longitude)
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
          const name = typeof msg.location?.name === 'string' ? msg.location.name.trim() : ''
          const address = typeof msg.location?.address === 'string' ? msg.location.address.trim() : ''
          messages.push({
            wamid,
            eventId: buildWhatsAppEventId(wamid),
            from,
            senderName,
            timestamp: kst.localIso,
            dateStr: kst.dateStr,
            type: 'location',
            text: name || address,
            location: { lat, lng, name, address }
          })
        } else if (rawType === 'image') {
          const mediaId = typeof msg.image?.id === 'string' ? msg.image.id.trim() : ''
          if (!mediaId) continue
          const mimeType = typeof msg.image?.mime_type === 'string' ? msg.image.mime_type.trim() : 'image/jpeg'
          const caption = typeof msg.image?.caption === 'string' ? msg.image.caption.trim() : ''
          messages.push({
            wamid,
            eventId: buildWhatsAppEventId(wamid),
            from,
            senderName,
            timestamp: kst.localIso,
            dateStr: kst.dateStr,
            type: 'image',
            text: caption,
            image: { mediaId, mimeType, caption }
          })
        }
      }
    }
  }

  return messages
}

const EXPLICIT_EXPENSE_PREFIX_RE = /^(?:#지출|#결제|#소비|#카드|지출\s*:|결제\s*:)\s*/i
const EXPLICIT_MEMO_PREFIX_RE = /^(?:#메모|#일기|#기록|메모\s*:|일기\s*:)\s*/i
const WON_AMOUNT_RE = /\b\d{1,3}(?:,\d{3})+\s*원|\b\d{3,8}\s*원/
const EXPENSE_HINT_RE = /(결제|승인|취소|출금|카드|페이|체크|현금|구매|구입|점심|저녁|아침|커피|카페|택시|주유|마트)/

/**
 * WhatsApp 텍스트 메시지를 지출(expense) vs 일반 메모(memo)로 분류하고 제목/본문 분리
 */
export function classifyWhatsAppText(rawText: string): ClassifiedWhatsAppText {
  const trimmed = String(rawText || '').trim()

  if (EXPLICIT_MEMO_PREFIX_RE.test(trimmed)) {
    const cleanText = trimmed.replace(EXPLICIT_MEMO_PREFIX_RE, '').trim() || trimmed
    const { title, description } = splitMemoTitleAndDescription(cleanText)
    return { kind: 'memo', title, description, cleanText }
  }

  const hasExplicitExpense = EXPLICIT_EXPENSE_PREFIX_RE.test(trimmed)
  const strippedExpense = hasExplicitExpense
    ? trimmed.replace(EXPLICIT_EXPENSE_PREFIX_RE, '').trim()
    : trimmed

  const hasWonAmount = WON_AMOUNT_RE.test(strippedExpense)
  const isSingleShortExpense
    = hasWonAmount
      && strippedExpense.split(/\r?\n/).length <= 3
      && (hasExplicitExpense || EXPENSE_HINT_RE.test(strippedExpense))

  if (isSingleShortExpense || (hasExplicitExpense && /\d{3,}/.test(strippedExpense))) {
    return {
      kind: 'expense',
      title: strippedExpense.slice(0, 60),
      description: strippedExpense,
      cleanText: strippedExpense
    }
  }

  const { title, description } = splitMemoTitleAndDescription(trimmed)
  return { kind: 'memo', title, description, cleanText: trimmed }
}

function splitMemoTitleAndDescription(text: string): { title: string, description: string } {
  const lines = text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)

  if (lines.length === 0) {
    return { title: 'WhatsApp 메모', description: '' }
  }

  if (lines.length === 1) {
    const single = lines[0]!
    if (single.length <= 60) {
      return { title: single, description: '' }
    }
    return {
      title: `${single.slice(0, 57)}...`,
      description: single
    }
  }

  const first = lines[0]!
  const rest = lines.slice(1).join('\n')
  if (first.length <= 60) {
    return { title: first, description: rest }
  }
  return {
    title: `${first.slice(0, 57)}...`,
    description: text
  }
}

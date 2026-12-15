import { timingSafeEqual } from 'node:crypto'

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

export interface ParsedTelegramMessage {
  updateId: number
  messageId: number
  chatId: string
  senderName: string
  senderUsername: string
  dateStr: string
  timestamp: string
  kind: 'start' | 'text' | 'photo' | 'location'
  linkCode?: string
  text?: string
  photoFileId?: string
  location?: {
    lat: number
    lng: number
  }
}

/**
 * Telegram Webhook 비밀 토큰 헤더(X-Telegram-Bot-Api-Secret-Token) 상수 시간 검증
 */
export function verifyTelegramSecretToken(
  headerToken?: string | null,
  expectedSecret?: string | null
): boolean {
  const expected = String(expectedSecret || '').trim()
  if (!expected) return true
  const provided = String(headerToken || '').trim()
  if (!provided) return false

  const bufA = Buffer.from(provided, 'utf8')
  const bufB = Buffer.from(expected, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * Telegram Bot API Update JSON에서 메시지(텍스트 · /start 연결 · 사진 · 위치)를 추출
 */
export function extractTelegramMessage(payload: unknown): ParsedTelegramMessage | null {
  if (!payload || typeof payload !== 'object') return null
  const update = payload as Record<string, unknown>
  const updateId = Number(update.update_id) || 0

  const msg = (update.message || update.edited_message) as Record<string, unknown> | undefined
  if (!msg || typeof msg !== 'object') return null

  const chat = msg.chat as Record<string, unknown> | undefined
  const from = msg.from as Record<string, unknown> | undefined
  if (!chat || chat.id == null) return null

  // 봇 자신이 보낸 메시지는 무시
  if (from?.is_bot === true) return null

  const chatId = String(chat.id)
  const messageId = Number(msg.message_id) || 0
  const firstName = typeof from?.first_name === 'string' ? from.first_name.trim() : ''
  const lastName = typeof from?.last_name === 'string' ? from.last_name.trim() : ''
  const senderUsername = typeof from?.username === 'string' ? from.username.trim() : ''
  const senderName = [firstName, lastName].filter(Boolean).join(' ') || senderUsername || `TG:${chatId}`

  const unixSec = Number(msg.date)
  const kst = Number.isFinite(unixSec) && unixSec > 0
    ? formatKstFromEpochMs(unixSec * 1000)
    : formatKstFromEpochMs(Date.now())

  const rawText = typeof msg.text === 'string' ? msg.text.trim() : ''
  const caption = typeof msg.caption === 'string' ? msg.caption.trim() : ''

  // 1) /start <linkCode> 계정 연결 명령어
  if (rawText) {
    const startMatch = rawText.match(/^\/start(?:@[a-zA-Z0-9_]+)?(?:\s+([a-zA-Z0-9_-]{4,64}))?$/i)
    if (startMatch) {
      return {
        updateId,
        messageId,
        chatId,
        senderName,
        senderUsername,
        dateStr: kst.dateStr,
        timestamp: kst.localIso,
        kind: 'start',
        linkCode: startMatch[1]?.trim() || ''
      }
    }
  }

  // 2) 위치 공유 메시지
  const loc = msg.location as Record<string, unknown> | undefined
  if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
    return {
      updateId,
      messageId,
      chatId,
      senderName,
      senderUsername,
      dateStr: kst.dateStr,
      timestamp: kst.localIso,
      kind: 'location',
      location: {
        lat: loc.latitude,
        lng: loc.longitude
      }
    }
  }

  // 3) 사진 메시지 (가장 큰 해상도의 PhotoSize 선택)
  const photos = Array.isArray(msg.photo) ? (msg.photo as Array<Record<string, unknown>>) : []
  if (photos.length > 0) {
    const largest = photos[photos.length - 1]
    const fileId = typeof largest?.file_id === 'string' ? largest.file_id : ''
    if (fileId) {
      return {
        updateId,
        messageId,
        chatId,
        senderName,
        senderUsername,
        dateStr: kst.dateStr,
        timestamp: kst.localIso,
        kind: 'photo',
        photoFileId: fileId,
        text: caption || undefined
      }
    }
  }

  // 4) 일반 텍스트 메시지 (기타 슬래시 명령 제외)
  if (rawText) {
    return {
      updateId,
      messageId,
      chatId,
      senderName,
      senderUsername,
      dateStr: kst.dateStr,
      timestamp: kst.localIso,
      kind: 'text',
      text: rawText
    }
  }

  return null
}

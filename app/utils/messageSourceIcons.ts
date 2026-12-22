import { detectAiService } from '#shared/utils/aiService'

/** 메시지 출처별 아이콘 (Telegram · WhatsApp 은 브랜드 로고) */
export const MESSAGE_SOURCE_ICONS = {
  telegram: 'i-simple-icons-telegram',
  whatsapp: 'i-simple-icons-whatsapp',
  card: 'i-lucide-credit-card',
  memo: 'i-lucide-sticky-note',
  storageMemo: 'i-lucide-message-square-text'
} as const

/** 공유로 저장한 AI 대화 (category 'ai-<서비스>') */
export const AI_CATEGORY_ICONS: Record<string, string> = {
  'ai-claude': 'i-simple-icons-claude',
  'ai-chatgpt': 'i-simple-icons-openai',
  'ai-gemini': 'i-simple-icons-googlegemini'
}

/** 기록 하나의 아이콘: 결제 → 카드, Telegram/WhatsApp → 로고(사진·위치는 그 내용 아이콘), 나머지 → 메모 */
export function getMessageSourceIcon(item: { source?: string | null, category?: string | null, description?: string | null, amount?: number | null }): string {
  if (item.source === 'card' || item.amount) return MESSAGE_SOURCE_ICONS.card
  // AI 대화: 공유 저장(category) 또는 본문의 대화 주소 (웹 기록 · 메신저로 보낸 링크)
  const ai = detectAiService(item)
  if (ai) return AI_CATEGORY_ICONS[`ai-${ai}`]!
  if (item.source === 'memo') return MESSAGE_SOURCE_ICONS.storageMemo
  if (item.source === 'telegram' || item.source === 'whatsapp') {
    if (item.category === 'media') return 'i-lucide-image'
    if (item.category === 'location') return 'i-lucide-map-pin'
    return MESSAGE_SOURCE_ICONS[item.source]
  }
  return MESSAGE_SOURCE_ICONS.memo
}

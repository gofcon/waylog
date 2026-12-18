/** 메시지 출처별 아이콘 (Telegram · WhatsApp 은 브랜드 로고) */
export const MESSAGE_SOURCE_ICONS = {
  telegram: 'i-simple-icons-telegram',
  whatsapp: 'i-simple-icons-whatsapp',
  card: 'i-lucide-credit-card',
  memo: 'i-lucide-sticky-note'
} as const

/** 공유로 저장한 AI 대화 (category 'ai-<서비스>') */
export const AI_CATEGORY_ICONS: Record<string, string> = {
  'ai-claude': 'i-simple-icons-claude',
  'ai-chatgpt': 'i-simple-icons-openai',
  'ai-gemini': 'i-simple-icons-googlegemini'
}

/** 기록 하나의 아이콘: 결제 → 카드, Telegram/WhatsApp → 로고(사진·위치는 그 내용 아이콘), 나머지 → 메모 */
export function getMessageSourceIcon(item: { source?: string | null, category?: string | null, amount?: number | null }): string {
  if (item.source === 'card' || item.amount) return MESSAGE_SOURCE_ICONS.card
  if (item.category && AI_CATEGORY_ICONS[item.category]) return AI_CATEGORY_ICONS[item.category]!
  if (item.source === 'telegram' || item.source === 'whatsapp') {
    if (item.category === 'media') return 'i-lucide-image'
    if (item.category === 'location') return 'i-lucide-map-pin'
    return MESSAGE_SOURCE_ICONS[item.source]
  }
  return MESSAGE_SOURCE_ICONS.memo
}

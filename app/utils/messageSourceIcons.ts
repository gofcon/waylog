import { isAppMessageSource } from '#shared/utils/eventSources'
import { detectAiService } from '#shared/utils/aiService'

/** 메시지 출처별 아이콘 (Telegram · WhatsApp 은 브랜드 로고) */
export const MESSAGE_SOURCE_ICONS = {
  telegram: 'i-simple-icons-telegram',
  whatsapp: 'i-simple-icons-whatsapp',
  card: 'i-lucide-credit-card',
  memo: 'i-lucide-sticky-note',
  storageMemo: 'i-lucide-message-square-text',
  sms: 'i-lucide-message-circle',
  notification: 'i-lucide-bell',
  share: 'i-lucide-share-2',
  others: 'i-lucide-inbox',
  folder: 'i-lucide-folder'
} as const

/** 공유로 저장한 AI 대화 (category 'ai-<서비스>') */
export const AI_CATEGORY_ICONS: Record<string, string> = {
  'ai-claude': 'i-simple-icons-claude',
  'ai-chatgpt': 'i-simple-icons-openai',
  'ai-gemini': 'i-simple-icons-googlegemini'
}

/** 메시지 기록의 저장소 서브폴더 키 추출 (metadata_json.folder 우선, 없으면 source/category 폴백) */
export function getMessageFolderKey(item: {
  source?: string | null
  category?: string | null
  amount?: number | null
  metadata_json?: string | null
}): string {
  if (item.metadata_json) {
    try {
      const parsed = JSON.parse(item.metadata_json) as { folder?: unknown }
      if (typeof parsed?.folder === 'string' && parsed.folder.trim()) {
        return parsed.folder.trim().toLowerCase()
      }
    } catch { /* ignore */ }
  }
  if (item.source === 'card' || item.amount) return 'pay'
  if (isAppMessageSource(item.source)) {
    const cat = (item.category || '').trim().toLowerCase()
    return cat || 'memo'
  }
  if (item.source === 'telegram') return 'telegram'
  return 'others'
}

/** 기록 하나의 아이콘: 결제 → 카드, Telegram/WhatsApp → 로고, 저장소 폴더(memo/others/커스텀) → 폴더별 아이콘 */
export function getMessageSourceIcon(item: {
  source?: string | null
  category?: string | null
  description?: string | null
  amount?: number | null
  metadata_json?: string | null
}): string {
  if (item.source === 'card' || item.amount) return MESSAGE_SOURCE_ICONS.card
  // AI 대화: 공유 저장(category) 또는 본문의 대화 주소 (웹 기록 · 메신저로 보낸 링크)
  const ai = detectAiService(item)
  if (ai) return AI_CATEGORY_ICONS[`ai-${ai}`]!
  if (isAppMessageSource(item.source)) {
    const folder = getMessageFolderKey(item)
    if (item.source === 'sms' || item.source === 'notification' || item.source === 'share') return MESSAGE_SOURCE_ICONS[item.source]
    if (folder === 'memo') return MESSAGE_SOURCE_ICONS.storageMemo
    if (folder === 'others') return MESSAGE_SOURCE_ICONS.others
    return MESSAGE_SOURCE_ICONS.folder
  }
  if (item.source === 'telegram' || item.source === 'whatsapp') {
    if (item.category === 'media') return 'i-lucide-image'
    if (item.category === 'location') return 'i-lucide-map-pin'
    return MESSAGE_SOURCE_ICONS[item.source]
  }
  return MESSAGE_SOURCE_ICONS.memo
}

import { isAppMessageSource } from '#shared/utils/eventSources'
import { detectAiService } from '#shared/utils/aiService'

export const locationSourceBadges = defineBadgeMap({
  'org': {
    label: 'settings.geocoding.scope.org',
    color: 'info',
    icon: 'i-lucide-building-2',
    title: 'settings.geocoding.sourceBadgeTitle.org'
  },
  'personal': {
    label: 'settings.geocoding.scope.personal',
    color: 'primary',
    title: 'settings.geocoding.sourceBadgeTitle.personal'
  },
  'personal:naver': {
    label: 'settings.geocoding.personalSources.naver',
    color: 'primary',
    title: 'settings.geocoding.sourceBadgeTitle.personal'
  },
  'personal:google': {
    label: 'settings.geocoding.personalSources.google',
    color: 'primary',
    title: 'settings.geocoding.sourceBadgeTitle.personal'
  },
  'personal:kakao': {
    label: 'settings.geocoding.personalSources.kakao',
    color: 'primary',
    title: 'settings.geocoding.sourceBadgeTitle.personal'
  },
  'personal:osm': {
    label: 'settings.geocoding.personalSources.osm',
    color: 'primary',
    title: 'settings.geocoding.sourceBadgeTitle.personal'
  },
  'personal:csv': {
    label: 'settings.geocoding.personalSources.csv',
    color: 'primary',
    title: 'settings.geocoding.sourceBadgeTitle.personal'
  },
  'personal:import': {
    label: 'settings.geocoding.personalSources.import',
    color: 'primary',
    title: 'settings.geocoding.sourceBadgeTitle.personal'
  },
  'custom': {
    label: 'settings.geocoding.sources.custom',
    color: 'info',
    title: 'settings.geocoding.sourceBadgeTitle.systemCustom'
  },
  'naver': {
    label: 'settings.geocoding.sources.naver',
    color: 'primary',
    title: 'settings.geocoding.sourceBadgeTitle.naver'
  },
  'google': {
    label: 'settings.geocoding.sources.google',
    color: 'info',
    title: 'settings.geocoding.sourceBadgeTitle.google'
  },
  'kakao': {
    label: 'settings.geocoding.sources.kakao',
    color: 'warning',
    title: 'settings.geocoding.sourceBadgeTitle.kakao'
  },
  'other': {
    label: 'settings.geocoding.sources.other',
    color: 'neutral',
    title: 'settings.geocoding.sourceBadgeTitle.system'
  }
})

export function getLocationSourceBadgeKey(row: {
  scope?: 'personal' | 'org' | 'system' | string | null
  owner_admin_yn?: string | null
  source?: string | null
}): string {
  if (row.scope === 'org') return 'org'
  const isPersonal = row.scope === 'personal' || (row.scope !== 'system' && row.owner_admin_yn === 'N')
  const src = (row.source || '').trim()

  if (isPersonal) {
    if (!src || src === 'custom') return 'personal'
    const key = `personal:${src}`
    return key in locationSourceBadges ? key : 'personal'
  }

  if (!src) return 'other'
  return src in locationSourceBadges ? src : src.toUpperCase()
}

export const messageSourceBadges = defineBadgeMap({
  'memo': { label: 'activity.messageList.sourceMemo', color: 'secondary', icon: 'i-lucide-message-square-text' },
  'sms': { label: 'activity.messageList.sourceSms', color: 'info', icon: 'i-lucide-message-circle' },
  'notification': { label: 'activity.messageList.sourceNotification', color: 'neutral', icon: 'i-lucide-bell' },
  'share': { label: 'activity.messageList.sourceShare', color: 'neutral', icon: 'i-lucide-share-2' },
  'others': { label: 'activity.messageList.sourceOthers', color: 'neutral', icon: 'i-lucide-inbox' },
  'whatsapp-media': { label: 'activity.messageList.sourceWhatsappPhoto', color: 'primary' },
  'whatsapp-location': { label: 'activity.messageList.sourceWhatsappLocation', color: 'primary' },
  'whatsapp': { label: 'activity.messageList.sourceWhatsapp', color: 'primary', icon: 'i-simple-icons-whatsapp' },
  'telegram-media': { label: 'activity.messageList.sourceTelegramPhoto', color: 'info' },
  'telegram-location': { label: 'activity.messageList.sourceTelegramLocation', color: 'info' },
  'telegram': { label: 'activity.messageList.sourceTelegram', color: 'info', icon: 'i-simple-icons-telegram' },
  'card': { label: 'activity.messageList.sourceCard', color: 'warning' },
  'expense': { label: 'activity.messageList.sourceManual', color: 'warning' },
  'manual': { label: 'activity.messageList.sourceManual', color: 'neutral' },
  'ai-claude': { label: 'activity.messageList.sourceAiClaude', color: 'secondary', icon: 'i-simple-icons-claude' },
  'ai-chatgpt': { label: 'activity.messageList.sourceAiChatgpt', color: 'secondary', icon: 'i-simple-icons-openai' },
  'ai-gemini': { label: 'activity.messageList.sourceAiGemini', color: 'secondary', icon: 'i-simple-icons-googlegemini' }
})

export function getMessageSourceBadgeKey(item: {
  source?: string | null
  category?: string | null
  description?: string | null
  amount?: number | null
}): string {
  // AI 대화(공유 · 웹 기록 · 메신저 링크)는 서비스 배지
  const ai = item.source === 'card' ? null : detectAiService(item)
  if (ai) return `ai-${ai}`
  if (isAppMessageSource(item.source)) {
    if (item.amount) return 'card'
    return item.source === 'memo' && item.category === 'others' ? 'others' : item.source!
  }
  if (item.source === 'whatsapp') {
    if (item.category === 'media') return 'whatsapp-media'
    if (item.category === 'location') return 'whatsapp-location'
    return 'whatsapp'
  }
  if (item.source === 'telegram') {
    if (item.category === 'media') return 'telegram-media'
    if (item.category === 'location') return 'telegram-location'
    return 'telegram'
  }
  if (item.source === 'card') return 'card'
  if (item.amount) return 'expense'
  return 'manual'
}

/** 활동 기록의 일기 반영 상태 (장소 · 메시지 · 웹) */
export const journalReflectBadges = defineBadgeMap({
  reflected: { label: 'activity.status.journalReflected', color: 'primary', icon: 'i-lucide-check-circle-2' },
  unreflected: { label: 'activity.status.journalUnreflected', color: 'neutral' }
})

/** 클라우드 사진의 장소 연결 상태 */
export const placeLinkBadges = defineBadgeMap({
  linked: { label: 'activity.status.placeLinked', color: 'primary', icon: 'i-lucide-map-pin-check' },
  unlinked: { label: 'activity.status.placeUnlinked', color: 'neutral' }
})

/** AI 기록을 가져온 곳 (활동 > AI) */
export const aiOriginBadges = defineBadgeMap({
  share: { label: 'activity.ai.originShare', color: 'neutral', icon: 'i-lucide-share-2' },
  web: { label: 'activity.ai.originWeb', color: 'neutral', icon: 'i-lucide-globe' },
  message: { label: 'activity.ai.originMessage', color: 'neutral', icon: 'i-lucide-message-circle' },
  export: { label: 'activity.ai.originExport', color: 'neutral', icon: 'i-lucide-file-archive' }
})

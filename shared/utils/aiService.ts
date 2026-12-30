// AI 서비스 사용 기록 판별 (공유로 저장한 대화 · 웹 기록 · 메신저로 보낸 대화 링크)
// 서버 SQL 조건(server/utils/aiEvents.ts)과 같은 기준을 유지할 것

export const AI_SERVICES = ['claude', 'chatgpt', 'gemini'] as const
export type AiService = typeof AI_SERVICES[number]

/** 주소 → 서비스. 서버 LIKE 조건처럼 글 안에 도메인이 들어 있으면 해당 서비스 */
const AI_URL_RULES: { service: AiService, re: RegExp }[] = [
  { service: 'claude', re: /claude\.ai/i },
  { service: 'chatgpt', re: /chatgpt\.com|chat\.openai\.com/i },
  { service: 'gemini', re: /gemini\.google|g\.co\/gemini/i }
]

/** 글 안의 주소로 AI 서비스 판별 (없으면 null) */
export function detectAiServiceFromText(text?: string | null): AiService | null {
  if (!text) return null
  return AI_URL_RULES.find(rule => rule.re.test(text))?.service ?? null
}

/** 기록 하나가 어느 AI 서비스 기록인지 (category 'ai-<서비스>' 우선, 없으면 본문 주소) */
export function detectAiService(item: { category?: string | null, description?: string | null }): AiService | null {
  const fromCategory = item.category?.startsWith('ai-') ? item.category.slice(3) : ''
  if ((AI_SERVICES as readonly string[]).includes(fromCategory)) return fromCategory as AiService
  return detectAiServiceFromText(item.description)
}

/** AI 기록을 어디서 가져왔는지: 휴대폰 공유 · 웹 기록 · 메신저 · 내보내기 파일 */
export type AiOrigin = 'share' | 'web' | 'message' | 'export'

export function detectAiOrigin(item: { source?: string | null, category?: string | null }): AiOrigin {
  if (item.source === 'ai') return 'export'
  if (item.source === 'chrome' || item.category === 'browse') return 'web'
  if (['telegram', 'whatsapp', 'sms', 'notification', 'memo'].includes(item.source || '')) return 'message'
  return 'share'
}

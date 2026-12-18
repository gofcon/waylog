// 휴대폰 공유 목록(share_target)으로 받은 글 정리 · AI 서비스 판별

export const SHARE_KINDS = ['claude', 'chatgpt', 'gemini', 'memo'] as const
export type ShareKind = typeof SHARE_KINDS[number]

const AI_HOSTS: { kind: Exclude<ShareKind, 'memo'>, re: RegExp }[] = [
  { kind: 'claude', re: /(^|\.)claude\.ai$/i },
  { kind: 'chatgpt', re: /(^|\.)(chatgpt\.com|chat\.openai\.com)$/i },
  // share.gemini.google: Gemini 앱의 대화 공유 주소
  { kind: 'gemini', re: /(^|\.)(gemini\.google\.com|gemini\.google|g\.co)$/i }
]

const URL_RE = /https?:\/\/[^\s<>"']+/gi
// 앱이 title 에 서비스 이름만 넣어 보내는 경우 (내용이 아니므로 버림)
const APP_NAME_TITLES = new Set(['claude', 'chatgpt', 'gemini', 'google gemini', 'openai'])

function hostOf(raw: string): string {
  try {
    return new URL(raw).hostname
  } catch {
    return ''
  }
}

/** 공유된 주소(없으면 글 안의 주소)로 어느 AI 서비스인지 판별. 모르면 'memo' */
export function detectShareKind(text: string, url?: string | null): ShareKind {
  const urls = [url || '', ...(text.match(URL_RE) || [])].filter(Boolean)
  for (const u of urls) {
    const host = hostOf(u)
    const hit = AI_HOSTS.find(h => h.re.test(host))
    if (hit) return hit.kind
  }
  return 'memo'
}

/**
 * title / text / url 을 한 본문으로 합침
 * - 앱마다 같은 내용을 title·text 에 겹쳐 보내거나 url 을 text 에 넣어 보내므로 중복 제거
 */
export function composeSharedText(title?: string | null, text?: string | null, url?: string | null): string {
  const rawTitle = (title || '').trim()
  const t = APP_NAME_TITLES.has(rawTitle.toLowerCase()) ? '' : rawTitle
  const body = (text || '').trim()
  const u = (url || '').trim()
  const parts: string[] = []
  if (t && !body.includes(t)) parts.push(t)
  if (body) parts.push(body)
  if (u && !body.includes(u)) parts.push(u)
  return parts.join('\n\n')
}

/** 본문 첫 줄(주소 제외)을 제목으로. 길면 말줄임 */
export function sharedTitleFrom(content: string, max = 80): string {
  const line = content
    .split('\n')
    .map(l => l.replace(URL_RE, '').trim())
    .find(Boolean) || ''
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

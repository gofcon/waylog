import { MESSAGE_SOURCES, sourceListSql } from '../../shared/utils/eventSources.ts'

// 활동 목록에서 AI 서비스 사용 기록을 가려내는 SQL 조건
// 화면 쪽 판별(shared/utils/aiService.ts)과 같은 기준 — 주소 규칙을 바꾸면 양쪽을 함께 고칠 것

const AI_URL_LIKE = [
  '%claude.ai%',
  '%chatgpt.com%',
  '%chat.openai.com%',
  '%gemini.google%',
  '%g.co/gemini%'
]

/**
 * AI 기록 조건: category 'ai-*' (공유로 저장한 대화) 또는 본문(웹 기록은 주소)에 AI 서비스 주소
 * - NULL 이면 NOT 조건이 행 전체를 빼 버리므로 COALESCE 로 빈 문자열 처리
 */
export function aiEventCondition(alias = ''): string {
  const col = (name: string) => `COALESCE(${alias ? `${alias}.` : ''}${name}, '')`
  const urls = AI_URL_LIKE.map(pattern => `${col('description')} LIKE '${pattern}'`).join(' OR ')
  return `(${col('category')} LIKE 'ai-%' OR ${urls})`
}

/** 메시지 화면이 다루는 출처 (AI 화면은 여기에 웹 기록 · 'ai'(내보내기 가져오기)를 더함) */
export const MESSAGE_SOURCES_SQL = sourceListSql(MESSAGE_SOURCES)

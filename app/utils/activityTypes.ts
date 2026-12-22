/** 활동 목록 조회 종류 (/api/activities?type=) */
export type ActivityFeedType = 'timeline' | 'messages' | 'browse' | 'ai'
export type ActivityMessageSourceFilter = 'all' | 'memo' | 'telegram' | 'whatsapp' | 'card' | 'manual'

/** 활동 화면 왼쪽 패널 필터 항목 (ActivityFilterList) */
export interface ActivityFilterItem {
  id: string
  label: string
  icon: string
  /** 선택되지 않았을 때 아이콘 색 (선택 시에는 primary 로 통일) */
  iconClass?: string
  count: number
  /** 날짜처럼 고정폭 글꼴이 어울리는 라벨 */
  mono?: boolean
  /** 말줄임된 라벨 전체를 보여줄 툴팁 */
  title?: string
}

export interface BrowseDomainSummary {
  domain: string
  count: number
}

/** 활동 > AI 왼쪽 필터 */
export type AiReflectFilter = 'all' | 'unreflected' | 'reflected'
export type AiServiceFilter = 'all' | 'claude' | 'chatgpt' | 'gemini' | 'other'
export type AiOriginFilter = 'all' | 'share' | 'web' | 'message' | 'export'

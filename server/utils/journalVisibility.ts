import { hasAmount } from '../../shared/utils/eventSources.ts'

/**
 * 일기 타임라인 노출 규칙 (순수 함수, 테스트 대상)
 * - 일기는 사람마다 따로: is_applied 는 조회자 기준, can_modify 는 조회자 소유 여부
 */
export interface JournalVisibilityEvent {
  id: string
  source: string
  title: string
  custom_title?: string | null
  timestamp: string
  amount?: number | null
  is_hidden?: number | null
  is_applied?: number | null
  can_modify?: boolean
}

/** 반영하지 않아도 내 일기에 나오는 기록인지. 모르는 출처는 나오지 않음 */
export const isShownByDefault = (ev: { source: string, amount?: number | null }) =>
  hasAmount(ev) || ['manual', 'card', 'ai'].includes(ev.source)

export function isEventVisibleInJournal(ev: JournalVisibilityEvent, journalContent: string): boolean {
  // 숨김은 원래 소유자 기준 — 내가 직접 반영한 항목은 내 일기에 유지
  if (ev.is_hidden === 1 && ev.is_applied !== 1) return false

  // 직접 적은 기록과 지출은 기본으로 표시 (방문 · 메시지 · 웹 기록은 활동에서 반영했을 때만)
  // - 단, 다른 구성원이 공유한 항목은 내가 반영했을 때만 (일기는 사람마다 따로)
  if (isShownByDefault(ev)) {
    return ev.can_modify !== false || ev.is_applied === 1
  }

  // 1. 이미 일기에 반영(is_applied === 1)된 장소는 일기 본문 글귀를 지우더라도 좌측 타임라인 및 지도에 계속 유지!
  if (ev.is_applied === 1) return true

  // 2. 또는 일기 본문에 명시적인 ID 주석(<!-- id:... -->)이 존재하는 경우 유지
  const hasId = Boolean(ev.id && journalContent.includes(ev.id))
  if (hasId) return true

  // 3. ID 마커가 전혀 없는 수동 작성 일기인 경우에만 [시간 + 장소명]으로 폴백 확인
  if (journalContent) {
    const evTime = ev.timestamp && ev.timestamp.includes('T') ? (ev.timestamp.split('T')[1] || '').substring(0, 5) : ''
    const hasAnyIdInJournal = journalContent.includes('<!-- id:')
    if (!hasAnyIdInJournal && evTime) {
      const displayTitle = (ev.custom_title || ev.title || '').trim()
      const isGenericTitle = ['차량 이동', '도보', '이동', '위치 기록', '정지'].includes(ev.title)
      const titleMatches = Boolean(
        !isGenericTitle
        && ((displayTitle && journalContent.includes(displayTitle)) || (ev.title && journalContent.includes(ev.title)))
      )
      return titleMatches && journalContent.includes(evTime)
    }
  }

  return false
}

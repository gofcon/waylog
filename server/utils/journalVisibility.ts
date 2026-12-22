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
  is_hidden?: number | null
  is_applied?: number | null
  can_modify?: boolean
}

export function isEventVisibleInJournal(ev: JournalVisibilityEvent, journalContent: string): boolean {
  // 숨김은 원래 소유자 기준 — 내가 직접 반영한 항목은 내 일기에 유지
  if (ev.is_hidden === 1 && ev.is_applied !== 1) return false

  // 수동 입력 항목 및 결제 내역은 타임라인에 기본 표시 (WhatsApp·GPS·크롬은 활동 내역에서 선택 반영 시 노출)
  // - 단, 다른 구성원이 공유한 항목은 내가 반영했을 때만 (일기는 사람마다 따로)
  if (
    ev.source !== 'timeline'
    && ev.source !== 'owntracks'
    && ev.source !== 'chrome'
    && ev.source !== 'whatsapp'
    && ev.source !== 'memo'
  ) {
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

/**
 * 기록(타임라인 이벤트) API — 일기 반영·취소, 삭제를 한곳에
 * - 활동 화면(Workspace), 일기 타임라인(TimelineView) 이 같은 호출을 사용
 * - 오류 알림은 호출하는 화면에서 notify.fromError 로 처리
 */
interface MessageResult {
  success: boolean
  message: string
}

export function useEventApi() {
  return {
    /** 내 일기에 반영 (가족 기록 포함, 조회 권한만 필요) */
    apply: (eventIds: string[]) =>
      $fetch<MessageResult>('/api/activities/apply', { method: 'POST', body: { eventIds } }),
    /** 내 일기에서 빼기 (원본·가족 일기는 그대로) */
    unapply: (eventIds: string[]) =>
      $fetch<MessageResult>('/api/activities/unapply', { method: 'POST', body: { eventIds } }),
    /** 본인 기록 완전 삭제 */
    remove: (eventId: string) =>
      $fetch<MessageResult>(`/api/events/${encodeURIComponent(eventId)}?permanent=true`, { method: 'DELETE' }),
    /** 본인 기록 여러 건 완전 삭제 (남의 기록이 섞이면 서버가 전체 거부) */
    removeMany: (ids: string[]) =>
      $fetch<MessageResult & { deletedCount: number }>('/api/events/batch-delete', { method: 'POST', body: { ids } }),
    /** 메시지·카드내역·메모를 방문 장소에 연결 (null = 연결 해제) */
    linkNode: (eventId: string, nodeEventId: string | null) =>
      $fetch<{ success: boolean }>(`/api/events/${encodeURIComponent(eventId)}/node-link`, { method: 'POST', body: { nodeEventId } }),
    /** 아직 연결되지 않은 내 기록을 방문 장소에 자동 연결 (date 가 없으면 모든 날짜) */
    autoLinkNodes: (date?: string, from?: string) =>
      $fetch<{ success: boolean, dates: number, linked: number }>('/api/activities/link-nodes', {
        method: 'POST',
        body: { ...(date ? { date } : {}), ...(date && from && from < date ? { from } : {}) }
      })
  }
}

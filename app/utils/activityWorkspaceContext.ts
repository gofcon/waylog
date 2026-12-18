import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { ContextMenuItem } from '@nuxt/ui'
import type {
  ActivitiesApiResponse,
  RefinedTimelineEvent,
  RouteNodeBadgeInfo
} from '#shared/types/domain'

export type ActivityWorkspaceMode = 'timeline' | 'messages' | 'browse'
export type ActivityMessageSourceFilter = 'all' | 'telegram' | 'whatsapp' | 'card' | 'manual'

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

export interface ActivityWorkspaceContext {
  mode: ComputedRef<ActivityWorkspaceMode>
  sharedDate: Ref<string>
  data: Ref<ActivitiesApiResponse | null | undefined>
  pending: Ref<boolean>
  currentList: ComputedRef<RefinedTimelineEvent[]>
  displayedList: ComputedRef<RefinedTimelineEvent[]>
  messageSummary: ComputedRef<{
    totalExpense: number
    telegramCount: number
    whatsappCount: number
    cardCount: number
    manualCount: number
  }>
  selectedMessageSource: Ref<ActivityMessageSourceFilter>
  browseDomains: ComputedRef<BrowseDomainSummary[]>
  selectedBrowseDomain: Ref<string>
  selectedUserId: Ref<string>
  showAllDates: Ref<boolean>
  sortOrder: Ref<'asc' | 'desc'>
  onlyUnreflected: Ref<boolean>
  selectedIds: Ref<string[]>
  focusedItemId: Ref<string | null>
  routeIndexMap: ComputedRef<Map<string, RouteNodeBadgeInfo>>
  longStayVisitList: ComputedRef<RefinedTimelineEvent[]>
  isAllSelected: ComputedRef<boolean>
  isApplying: Ref<boolean>
  isUnapplying: Ref<boolean>
  isDeleting: Ref<boolean>
  applyingItemId: Ref<string | null>
  unapplyingItemId: Ref<string | null>
  deletingItemId: Ref<string | null>
  uploadingPhotoItemId: Ref<string | null>
  bulkContextMenuItems: ComputedRef<ContextMenuItem[][]>
  toggleAllDates: () => void
  toggleSortOrder: () => void
  toggleSelectAll: () => void
  selectLongStayVisits: () => void
  applySelectedToJournal: () => Promise<void>
  unapplySelectedFromJournal: () => Promise<void>
  deleteSelectedItems: () => Promise<void>
  isLinkingNodes: Ref<boolean>
  /** 구간 조회 시작일 ('' = 단일 날짜) */
  queryFrom: ComputedRef<string>
  linkNodesForCurrentDate: () => Promise<void>
  selectItem: (item: RefinedTimelineEvent) => void
  applySingleItem: (item: RefinedTimelineEvent) => Promise<void>
  unapplySingleItem: (item: RefinedTimelineEvent) => Promise<void>
  openEditModal: (item: RefinedTimelineEvent) => void
  deleteSingleItem: (item: RefinedTimelineEvent) => Promise<void>
  triggerDirectPhotoUpload: (item: RefinedTimelineEvent) => void
  openPhotoLightbox: (item: RefinedTimelineEvent, photoIndex: number) => void
  goToJournal: (dateStr: string) => void
}

export const ACTIVITY_WORKSPACE_KEY: InjectionKey<ActivityWorkspaceContext> = Symbol('activity-workspace')

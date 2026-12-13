import type { ComputedRef, InjectionKey, Ref } from 'vue';
import type { ContextMenuItem, DropdownMenuItem } from '@nuxt/ui';
import type {
  ActivitiesApiResponse,
  RefinedTimelineEvent,
  RouteNodeBadgeInfo
} from '#shared/types/domain';

export type ActivityWorkspaceMode = 'timeline' | 'messages' | 'browse';

export interface ActivityWorkspaceContext {
  mode: ComputedRef<ActivityWorkspaceMode>;
  sharedDate: Ref<string>;
  data: Ref<ActivitiesApiResponse | null | undefined>;
  pending: Ref<boolean>;
  currentList: ComputedRef<RefinedTimelineEvent[]>;
  messageSummary: ComputedRef<{
    totalExpense: number;
    whatsappCount: number;
    cardCount: number;
    manualCount: number;
  }>;
  selectedUserId: Ref<string>;
  showAllDates: Ref<boolean>;
  sortOrder: Ref<'asc' | 'desc'>;
  onlyUnreflected: Ref<boolean>;
  selectedIds: Ref<string[]>;
  focusedItemId: Ref<string | null>;
  routeIndexMap: ComputedRef<Map<string, RouteNodeBadgeInfo>>;
  longStayVisitList: ComputedRef<RefinedTimelineEvent[]>;
  isAllSelected: ComputedRef<boolean>;
  isSyncingRelay: Ref<boolean>;
  isSyncingChrome: Ref<boolean>;
  isSyncingExpenseRelay: Ref<boolean>;
  isApplying: Ref<boolean>;
  isUnapplying: Ref<boolean>;
  isDeleting: Ref<boolean>;
  applyingItemId: Ref<string | null>;
  unapplyingItemId: Ref<string | null>;
  deletingItemId: Ref<string | null>;
  uploadingPhotoItemId: Ref<string | null>;
  isPhotoUploadModalOpen: Ref<boolean>;
  timelineSyncMenuItems: ComputedRef<DropdownMenuItem[][]>;
  bulkContextMenuItems: ComputedRef<ContextMenuItem[][]>;
  triggerRelaySync: (options?: { fullSync?: boolean; date?: string }) => Promise<void>;
  triggerChromeSync: () => Promise<void>;
  triggerExpenseRelaySync: () => Promise<void>;
  toggleAllDates: () => void;
  toggleSortOrder: () => void;
  toggleSelectAll: () => void;
  selectLongStayVisits: () => void;
  applySelectedToJournal: () => Promise<void>;
  unapplySelectedFromJournal: () => Promise<void>;
  deleteSelectedItems: () => Promise<void>;
  selectItem: (item: RefinedTimelineEvent) => void;
  applySingleItem: (item: RefinedTimelineEvent) => Promise<void>;
  unapplySingleItem: (item: RefinedTimelineEvent) => Promise<void>;
  openEditModal: (item: RefinedTimelineEvent) => void;
  deleteSingleItem: (item: RefinedTimelineEvent) => Promise<void>;
  triggerDirectPhotoUpload: (item: RefinedTimelineEvent) => void;
  openPhotoLightbox: (item: RefinedTimelineEvent, photoIndex: number) => void;
  goToJournal: (dateStr: string) => void;
}

export const ACTIVITY_WORKSPACE_KEY: InjectionKey<ActivityWorkspaceContext> = Symbol('activity-workspace');

<template>
  <div :class="mode === 'timeline' ? 'h-full overflow-hidden flex flex-col' : ''">
    <!-- 페이지에서 직접 선언한 AppPanelTeleport 등의 슬롯 렌더링 -->
    <slot />

    <!-- Main 영역: 타임라인은 지도 풀뷰, 메시지·지출/웹 브라우징은 전체 폭 목록 -->
    <div v-if="mode === 'timeline'" class="flex-1 min-h-0 w-full">
      <ClientOnly>
        <ActivityRouteMap
          :items="currentList"
          :selected-id="focusedItemId"
          :selected-date="effectiveDate"
          :all-dates="data?.allDates"
          @select="handleMapSelect"
          @update:selected-date="onMapDateUpdate"
          @location-updated="handleLocationUpdated"
        />
        <template #fallback>
          <div class="h-full flex flex-col items-center justify-center text-zinc-500 dark:text-zinc-400">
            <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
            <p class="text-xs font-medium">지도 컴포넌트를 불러오는 중입니다...</p>
          </div>
        </template>
      </ClientOnly>
    </div>

    <!-- Main 영역 (메시지 · 지출): 전체 폭 목록 유지 -->
    <div v-else-if="mode === 'messages'" class="max-w-5xl mx-auto p-3 lg:p-6 space-y-3">
      <div v-if="pending" class="py-16 text-center text-zinc-500 dark:text-zinc-400">
        <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
        <p class="text-sm font-medium">메시지·지출 기록을 불러오는 중입니다...</p>
      </div>

      <template v-else>
        <ActivityBulkActionBar
          v-model:selected-user-id="selectedUserId"
          :family-members="data?.familyMembers"
          :only-unreflected="onlyUnreflected"
          :sort-order="sortOrder"
          :total-count="displayedList.length"
          :selected-count="selectedIds.length"
          :is-all-selected="isAllSelected"
          :is-applying="isApplying"
          :is-unapplying="isUnapplying"
          :is-deleting="isDeleting"
          @toggle-select-all="toggleSelectAll"
          @toggle-unreflected="onlyUnreflected = !onlyUnreflected"
          @apply-selected="applySelectedToJournal"
          @unapply-selected="unapplySelectedFromJournal"
          @delete-selected="deleteSelectedItems"
          @set-sort-order="sortOrder = $event"
        />

        <UContextMenu :items="bulkContextMenuItems">
          <ActivityMessageList
            :items="displayedList"
            v-model:selected-ids="selectedIds"
            :applying-item-id="applyingItemId"
            :unapplying-item-id="unapplyingItemId"
            :deleting-item-id="deletingItemId"
            :uploading-photo-item-id="uploadingPhotoItemId"
            @apply="applySingleItem"
            @unapply="unapplySingleItem"
            @edit="openEditModal"
            @delete="deleteSingleItem"
            @attach-photo="triggerDirectPhotoUpload"
            @open-photo="openPhotoLightbox"
            @go-to-journal="goToJournal"
          />
        </UContextMenu>
      </template>
    </div>

    <!-- Main 영역 (웹 브라우징): 방문 기록 목록 유지 -->
    <div v-else class="max-w-5xl mx-auto p-3 lg:p-6 space-y-3">
      <div v-if="pending" class="py-16 text-center text-zinc-500 dark:text-zinc-400">
        <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
        <p class="text-sm font-medium">방문 기록을 불러오는 중입니다...</p>
      </div>

      <template v-else>
        <ActivityBulkActionBar
          v-model:selected-user-id="selectedUserId"
          :family-members="data?.familyMembers"
          :only-unreflected="onlyUnreflected"
          :sort-order="sortOrder"
          :total-count="displayedList.length"
          :selected-count="selectedIds.length"
          :is-all-selected="isAllSelected"
          :is-applying="isApplying"
          :is-unapplying="isUnapplying"
          :is-deleting="isDeleting"
          @toggle-select-all="toggleSelectAll"
          @toggle-unreflected="onlyUnreflected = !onlyUnreflected"
          @apply-selected="applySelectedToJournal"
          @unapply-selected="unapplySelectedFromJournal"
          @delete-selected="deleteSelectedItems"
          @set-sort-order="sortOrder = $event"
        />

        <UContextMenu :items="bulkContextMenuItems">
          <ActivityBrowseList
            :items="displayedList"
            v-model:selected-ids="selectedIds"
            :applying-item-id="applyingItemId"
            :unapplying-item-id="unapplyingItemId"
            :deleting-item-id="deletingItemId"
            @apply="applySingleItem"
            @unapply="unapplySingleItem"
            @edit="openEditModal"
            @delete="deleteSingleItem"
            @go-to-journal="goToJournal"
          />
        </UContextMenu>
      </template>
    </div>

    <!-- 공통 모달 & 파일 입력 -->
    <EditEventModal
      :is-open="isEditModalOpen"
      :event-data="editingItem"
      @close="isEditModalOpen = false"
      @updated="onItemUpdated"
    />

    <input
      ref="directPhotoInputRef"
      type="file"
      multiple
      accept="image/jpeg,image/png,image/webp,image/gif"
      class="hidden"
      @change="handleDirectPhotoSelected"
    />

    <PhotoLightboxModal
      :is-open="lightboxState.isOpen"
      :photos="lightboxState.photos"
      :initial-index="lightboxState.index"
      :place-title="lightboxState.placeTitle"
      @close="lightboxState.isOpen = false"
      @deleted="onPhotoDeleted"
      @updated="onPhotoCaptionUpdated"
    />
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import type { ContextMenuItem } from '@nuxt/ui';
import type {
  ActivitiesApiResponse,
  EventPhoto,
  RefinedTimelineEvent,
  RouteNodeBadgeInfo
} from '#shared/types/domain';
import { getNodeColorInfo } from '~/utils/nodeColor';
import {
  ACTIVITY_WORKSPACE_KEY,
  type ActivityMessageSourceFilter,
  type BrowseDomainSummary
} from '~/utils/activityWorkspaceContext';

const props = defineProps<{
  mode: 'timeline' | 'messages' | 'browse';
}>();

const route = useRoute();
const router = useRouter();
const { currentColor } = useActivityTheme();
const { notifySuccess, notifyError, confirmAction } = useAppFeedback();
const { selectedDate: sharedDate, setDate: setSharedDate } = useSelectedDate();
const { syncVersion } = useActivitySync();

const queryType = computed(() => props.mode);
const queryToday = computed(() => dayjs().format('YYYY-MM-DD'));
const showAllDates = ref(route.query.date === 'all');
const queryDate = computed(() => (showAllDates.value ? '' : sharedDate.value));

watch(sharedDate, () => {
  showAllDates.value = false;
});

const onlyUnreflected = ref(false);
const sortOrder = ref<'asc' | 'desc'>('asc');
const selectedUserId = ref('all');
const selectedMessageSource = ref<ActivityMessageSourceFilter>('all');
const selectedBrowseDomain = ref('all');

const selectedIds = ref<string[]>([]);
const focusedItemId = ref<string | null>(null);

const isApplying = ref(false);
const applyingItemId = ref<string | null>(null);
const isUnapplying = ref(false);
const unapplyingItemId = ref<string | null>(null);
const deletingItemId = ref<string | null>(null);
const isDeleting = ref(false);

const { data, pending, refresh } = useLazyFetch<ActivitiesApiResponse>(() => '/api/activities', {
  query: {
    type: queryType,
    date: queryDate,
    today: queryToday,
    unreflected: onlyUnreflected,
    sort: sortOrder,
    userId: selectedUserId
  },
  watch: [queryType, queryDate, onlyUnreflected, sortOrder, selectedUserId]
});

watch(syncVersion, () => {
  refresh();
});

const effectiveDate = computed(() => {
  return showAllDates.value ? '' : sharedDate.value;
});

const toggleAllDates = () => {
  showAllDates.value = !showAllDates.value;
};

const onMapDateUpdate = (newDate: string) => {
  if (!newDate) {
    showAllDates.value = true;
    return;
  }
  showAllDates.value = false;
  setSharedDate(newDate);
};

const toggleSortOrder = () => {
  sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
};

const getErrorMessage = (err: unknown, fallback = '알 수 없는 오류'): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || fallback;
};

const bulkContextMenuItems = computed<ContextMenuItem[][]>(() => [
  [
    {
      label: `선택 반영 (${selectedIds.value.length}개)`,
      icon: 'i-lucide-sparkles',
      disabled: selectedIds.value.length === 0 || isApplying.value,
      onSelect: () => applySelectedToJournal()
    },
    {
      label: '선택 항목 반영 취소',
      icon: 'i-lucide-undo-2',
      disabled: selectedIds.value.length === 0 || isUnapplying.value,
      onSelect: () => unapplySelectedFromJournal()
    },
    {
      label: '선택 항목 삭제',
      icon: 'i-lucide-trash-2',
      color: 'error',
      disabled: selectedIds.value.length === 0 || isDeleting.value,
      onSelect: () => deleteSelectedItems()
    }
  ],
  [
    {
      label: '미반영 항목만 보기',
      icon: onlyUnreflected.value ? 'i-lucide-check' : 'i-lucide-filter',
      color: onlyUnreflected.value ? 'primary' : undefined,
      onSelect: () => { onlyUnreflected.value = !onlyUnreflected.value; }
    }
  ],
  [
    {
      label: '시간순 (오름차순)',
      icon: sortOrder.value === 'asc' ? 'i-lucide-check' : 'i-lucide-arrow-up-narrow-wide',
      color: sortOrder.value === 'asc' ? 'primary' : undefined,
      onSelect: () => { sortOrder.value = 'asc'; }
    },
    {
      label: '최신순 (내림차순)',
      icon: sortOrder.value === 'desc' ? 'i-lucide-check' : 'i-lucide-arrow-down-wide-narrow',
      color: sortOrder.value === 'desc' ? 'primary' : undefined,
      onSelect: () => { sortOrder.value = 'desc'; }
    }
  ]
]);

const currentList = computed<RefinedTimelineEvent[]>(() => {
  const list = (data.value?.activities || []).slice();
  return list.sort((a, b) => {
    const timeA = new Date(a.timestamp).getTime();
    const timeB = new Date(b.timestamp).getTime();
    return sortOrder.value === 'asc' ? timeA - timeB : timeB - timeA;
  });
});

const messageSummary = computed(() => {
  let totalExpense = 0;
  let whatsappCount = 0;
  let cardCount = 0;
  let manualCount = 0;
  for (const item of currentList.value) {
    if (item.amount) totalExpense += Number(item.amount) || 0;
    if (item.source === 'whatsapp') whatsappCount++;
    else if (item.source === 'card') cardCount++;
    else manualCount++;
  }
  return { totalExpense, whatsappCount, cardCount, manualCount };
});

const extractDomain = (url?: string | null): string => {
  if (!url) return '기타';
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '') || '기타';
  } catch {
    return '기타';
  }
};

const browseDomains = computed<BrowseDomainSummary[]>(() => {
  if (props.mode !== 'browse') return [];
  const counts = new Map<string, number>();
  for (const item of currentList.value) {
    const domain = extractDomain(item.description);
    counts.set(domain, (counts.get(domain) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
});

const displayedList = computed<RefinedTimelineEvent[]>(() => {
  if (props.mode === 'messages' && selectedMessageSource.value !== 'all') {
    if (selectedMessageSource.value === 'whatsapp') {
      return currentList.value.filter(item => item.source === 'whatsapp');
    }
    if (selectedMessageSource.value === 'card') {
      return currentList.value.filter(item => item.source === 'card');
    }
    return currentList.value.filter(item => item.source !== 'whatsapp' && item.source !== 'card');
  }
  if (props.mode === 'browse' && selectedBrowseDomain.value !== 'all') {
    return currentList.value.filter(item => extractDomain(item.description) === selectedBrowseDomain.value);
  }
  return currentList.value;
});

watch(
  () => browseDomains.value,
  (domains) => {
    if (
      selectedBrowseDomain.value !== 'all'
      && !domains.some(d => d.domain === selectedBrowseDomain.value)
    ) {
      selectedBrowseDomain.value = 'all';
    }
  }
);

watch(
  () => [selectedMessageSource.value, selectedBrowseDomain.value],
  () => {
    const validIds = new Set(displayedList.value.map(item => item.id));
    selectedIds.value = selectedIds.value.filter(id => validIds.has(id));
  }
);

const longStayVisitList = computed(() => {
  return currentList.value.filter(item => {
    const isVisit = !item.is_activity && !item.is_path;
    const duration = item.duration_minutes ?? 0;
    return isVisit && duration >= 15 && !item.isIncludedInJournal;
  });
});

const selectLongStayVisits = () => {
  selectedIds.value = longStayVisitList.value.map(item => item.id);
};

watch(
  () => currentList.value,
  () => {
    if (props.mode === 'timeline') {
      selectedIds.value = longStayVisitList.value.map(item => item.id);
    }
  },
  { immediate: true }
);

const routeIndexMap = computed(() => {
  const map = new Map<string, RouteNodeBadgeInfo>();

  const groups = new Map<string, RefinedTimelineEvent[]>();
  for (const item of currentList.value) {
    const lat = typeof item.lat === 'number' ? item.lat : Number(item.lat);
    const lng = typeof item.lng === 'number' ? item.lng : Number(item.lng);
    if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
      const dateKey = item.journal_date || item.timestamp?.split('T')[0] || '';
      if (!groups.has(dateKey)) groups.set(dateKey, []);
      groups.get(dateKey)!.push(item);
    }
  }

  for (const [, list] of groups.entries()) {
    list.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    list.forEach((item, idx) => {
      const isStart = idx === 0;
      const isEnd = idx === list.length - 1 && list.length > 1;
      const durationMins = item.duration_minutes ?? 0;

      const colorInfo = getNodeColorInfo(
        isStart,
        isEnd,
        durationMins,
        item.is_activity,
        item.activity_type,
        item.distance_meters,
        currentColor.value
      );

      map.set(item.id, {
        index: idx + 1,
        isStart,
        isEnd,
        totalInDay: list.length,
        color: colorInfo.color,
        badgeBg: colorInfo.badgeBg,
        badgeText: colorInfo.badgeText,
        label: colorInfo.label,
        desc: colorInfo.desc,
        durationMinutes: durationMins,
        isActivity: colorInfo.isActivity,
        icon: colorInfo.icon
      });
    });
  }
  return map;
});

const selectItem = (item: RefinedTimelineEvent) => {
  focusedItemId.value = item.id;
};

const handleMapSelect = (itemId: string) => {
  focusedItemId.value = itemId;
  nextTick(() => {
    const el = document.getElementById(`activity-card-${itemId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
};

const isAllSelected = computed(() => {
  if (displayedList.value.length === 0) return false;
  return displayedList.value.every(item => selectedIds.value.includes(item.id));
});

const toggleSelectAll = () => {
  selectedIds.value = isAllSelected.value ? [] : displayedList.value.map(item => item.id);
};

const applySingleItem = async (item: RefinedTimelineEvent) => {
  applyingItemId.value = item.id;
  try {
    await $fetch('/api/activities/apply', {
      method: 'POST',
      body: { eventIds: [item.id] }
    });
    notifySuccess('일기 반영 완료', `"${item.custom_title || item.title}" 항목이 일기에 반영되었습니다.`);
    await refresh();
  } catch (err) {
    notifyError('일기 반영 실패', getErrorMessage(err));
  } finally {
    applyingItemId.value = null;
  }
};

const applySelectedToJournal = async () => {
  if (selectedIds.value.length === 0) return;
  isApplying.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/activities/apply', {
      method: 'POST',
      body: { eventIds: selectedIds.value }
    });
    notifySuccess('일괄 반영 완료', res.message);
    selectedIds.value = [];
    await refresh();
  } catch (err) {
    notifyError('일기 반영 실패', getErrorMessage(err));
  } finally {
    isApplying.value = false;
  }
};

const unapplySingleItem = async (item: RefinedTimelineEvent) => {
  const ok = await confirmAction({
    title: '일기 반영 취소',
    message: `"${item.custom_title || item.title}" 항목을 일기 및 타임라인에서 제외(반영 취소)하시겠습니까?`,
    confirmLabel: '반영 취소'
  });
  if (!ok) return;
  unapplyingItemId.value = item.id;
  try {
    await $fetch('/api/activities/unapply', {
      method: 'POST',
      body: { eventIds: [item.id] }
    });
    notifySuccess('반영 취소 완료', `"${item.custom_title || item.title}" 항목이 제외되었습니다.`);
    await refresh();
  } catch (err) {
    notifyError('반영 취소 실패', getErrorMessage(err));
  } finally {
    unapplyingItemId.value = null;
  }
};

const unapplySelectedFromJournal = async () => {
  if (selectedIds.value.length === 0) return;
  const ok = await confirmAction({
    title: '선택 항목 반영 취소',
    message: `선택한 ${selectedIds.value.length}개 항목을 일기 및 타임라인에서 제외(반영 취소)하시겠습니까?`,
    confirmLabel: '반영 취소'
  });
  if (!ok) return;
  isUnapplying.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/activities/unapply', {
      method: 'POST',
      body: { eventIds: selectedIds.value }
    });
    notifySuccess('일괄 반영 취소 완료', res.message);
    selectedIds.value = [];
    await refresh();
  } catch (err) {
    notifyError('반영 취소 실패', getErrorMessage(err));
  } finally {
    isUnapplying.value = false;
  }
};

const goToJournal = (dateStr: string) => {
  setSharedDate(dateStr);
  router.push(`/?date=${dateStr}`);
};

const handleLocationUpdated = (updatedEvent: RefinedTimelineEvent) => {
  if (!updatedEvent?.id) return;

  if (data.value && Array.isArray(data.value.activities)) {
    const target = data.value.activities.find(a => a.id === updatedEvent.id);
    if (target) {
      target.lat = updatedEvent.lat;
      target.lng = updatedEvent.lng;
      target.title = updatedEvent.title;
      target.description = updatedEvent.description;
      if (updatedEvent.custom_title !== undefined) target.custom_title = updatedEvent.custom_title;
    }
  }

  notifySuccess('노드 위치 이동 완료', `[${updatedEvent.custom_title || updatedEvent.title}] (으)로 위치 및 주소가 자동 갱신되었습니다.`);
  refresh();
};

// 수정 모달
const isEditModalOpen = ref(false);
const editingItem = ref<RefinedTimelineEvent | null>(null);

const openEditModal = (item: RefinedTimelineEvent) => {
  editingItem.value = { ...item };
  isEditModalOpen.value = true;
};

const onItemUpdated = (updatedEvent?: RefinedTimelineEvent) => {
  if (updatedEvent && data.value && Array.isArray(data.value.activities)) {
    const target = data.value.activities.find(a => a.id === updatedEvent.id);
    if (target) {
      target.custom_title = updatedEvent.custom_title;
      target.title = updatedEvent.title;
      target.description = updatedEvent.description;
      target.category = updatedEvent.category;
      target.timestamp = updatedEvent.timestamp;
      target.amount = updatedEvent.amount;
    }
  }
  const display = updatedEvent?.custom_title || updatedEvent?.title || '항목';
  notifySuccess('정보 수정 완료', `[${display}] 정보가 성공적으로 수정되었습니다.`);
  refresh();
};

// 삭제
const deleteSingleItem = async (item: RefinedTimelineEvent) => {
  const name = item.custom_title || item.title;
  const ok = await confirmAction({
    title: '활동 항목 삭제',
    message: `"${name}" 항목을 완전히 삭제하시겠습니까?\n(일기 본문에 자동 반영된 항목만 함께 제거되며, 직접 작성한 문장은 보존됩니다.)`,
    confirmLabel: '완전 삭제',
    destructive: true
  });
  if (!ok) return;

  deletingItemId.value = item.id;
  try {
    await $fetch(`/api/events/${item.id}?permanent=true`, {
      method: 'DELETE'
    });
    notifySuccess('삭제 완료', `"${name}" 항목이 삭제되었습니다.`);
    selectedIds.value = selectedIds.value.filter(id => id !== item.id);
    await refresh();
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err));
  } finally {
    deletingItemId.value = null;
  }
};

const deleteSelectedItems = async () => {
  if (selectedIds.value.length === 0) return;
  const ok = await confirmAction({
    title: '선택 항목 일괄 삭제',
    message: `선택한 ${selectedIds.value.length}개 항목을 완전히 삭제하시겠습니까?\n(일기 본문에 자동 반영된 항목만 함께 제거되며, 직접 작성한 문장은 보존됩니다.)`,
    confirmLabel: '일괄 삭제',
    destructive: true
  });
  if (!ok) return;

  isDeleting.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string; deletedCount: number }>('/api/events/batch-delete', {
      method: 'POST',
      body: { ids: selectedIds.value }
    });
    notifySuccess('일괄 삭제 완료', res.message);
    selectedIds.value = [];
    await refresh();
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err));
  } finally {
    isDeleting.value = false;
  }
};

// 사진 직접 첨부 / 라이트박스
const directPhotoInputRef = ref<HTMLInputElement | null>(null);
const directPhotoTargetItem = ref<RefinedTimelineEvent | null>(null);
const uploadingPhotoItemId = ref<string | null>(null);

const lightboxState = reactive<{
  isOpen: boolean;
  photos: EventPhoto[];
  index: number;
  placeTitle: string;
}>({
  isOpen: false,
  photos: [],
  index: 0,
  placeTitle: ''
});

const triggerDirectPhotoUpload = (item: RefinedTimelineEvent) => {
  directPhotoTargetItem.value = item;
  directPhotoInputRef.value?.click();
};

const { uploadPhotos } = usePhotoUpload();

const handleDirectPhotoSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  const target = directPhotoTargetItem.value;
  if (!files.length || !target) return;

  uploadingPhotoItemId.value = target.id;
  try {
    const res = await uploadPhotos(files, {
      eventId: target.id,
      date: target.journal_date
    });
    notifySuccess('사진 첨부 완료', res.message);
    await refresh();
  } catch (err) {
    notifyError('사진 첨부 실패', getErrorMessage(err));
  } finally {
    uploadingPhotoItemId.value = null;
    directPhotoTargetItem.value = null;
    input.value = '';
  }
};

const openPhotoLightbox = (item: RefinedTimelineEvent, photoIndex: number) => {
  if (!item.photos || item.photos.length === 0) return;
  lightboxState.photos = [...item.photos];
  lightboxState.index = photoIndex;
  lightboxState.placeTitle = item.custom_title || item.title;
  lightboxState.isOpen = true;
};

const onPhotoDeleted = async (photoId: string) => {
  lightboxState.photos = lightboxState.photos.filter(p => p.id !== photoId);
  await refresh();
};

const onPhotoCaptionUpdated = async ({ id, caption }: { id: string; caption: string }) => {
  const target = lightboxState.photos.find(p => p.id === id);
  if (target) target.caption = caption;
  await refresh();
};

provide(ACTIVITY_WORKSPACE_KEY, {
  mode: queryType,
  sharedDate,
  data,
  pending,
  currentList,
  displayedList,
  messageSummary,
  selectedMessageSource,
  browseDomains,
  selectedBrowseDomain,
  selectedUserId,
  showAllDates,
  sortOrder,
  onlyUnreflected,
  selectedIds,
  focusedItemId,
  routeIndexMap,
  longStayVisitList,
  isAllSelected,
  isApplying,
  isUnapplying,
  isDeleting,
  applyingItemId,
  unapplyingItemId,
  deletingItemId,
  uploadingPhotoItemId,
  bulkContextMenuItems,
  toggleAllDates,
  toggleSortOrder,
  toggleSelectAll,
  selectLongStayVisits,
  applySelectedToJournal,
  unapplySelectedFromJournal,
  deleteSelectedItems,
  selectItem,
  applySingleItem,
  unapplySingleItem,
  openEditModal,
  deleteSingleItem,
  triggerDirectPhotoUpload,
  openPhotoLightbox,
  goToJournal
});
</script>

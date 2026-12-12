<template>
  <div class="max-w-7xl mx-auto p-3 sm:p-5 lg:p-6 space-y-5">
    <!-- 헤더 및 필터 영역 -->
    <ActivityFilterHeader
      :active-tab="activeTab"
      :family-members="data?.familyMembers || []"
      v-model:selected-user-id="selectedUserId"
      :effective-date="effectiveDate"
      :show-all-dates="showAllDates"
      v-model:only-unreflected="onlyUnreflected"
      :sort-order="sortOrder"
      :is-syncing-relay="isSyncingRelay"
      @toggle-all-dates="toggleAllDates"
      @toggle-sort="toggleSortOrder"
      @sync-relay="triggerRelaySync"
      @open-photo-upload="isPhotoUploadModalOpen = true"
      @change-tab="changeTab"
    />

    <!-- 로딩 스켈레톤 상태 -->
    <div v-if="pending" class="py-16 text-center text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
      <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
      <p class="text-sm font-medium">활동 내역을 불러오는 중입니다...</p>
    </div>

    <!-- 1. 위치 / 이동 타임라인 탭 -->
    <div v-else-if="activeTab === 'timeline'" class="flex flex-col lg:flex-row gap-4 items-start">
      <div class="w-full lg:w-[420px] xl:w-[460px] shrink-0 flex flex-col gap-3">
        <ActivityBulkActionBar
          compact
          show-long-stay-button
          :total-count="currentList.length"
          :selected-count="selectedIds.length"
          :long-stay-count="longStayVisitList.length"
          :is-all-selected="isAllSelected"
          :is-applying="isApplying"
          :is-unapplying="isUnapplying"
          :is-deleting="isDeleting"
          @toggle-select-all="toggleSelectAll"
          @select-long-stay="selectLongStayVisits"
          @apply-selected="applySelectedToJournal"
          @unapply-selected="unapplySelectedFromJournal"
          @delete-selected="deleteSelectedItems"
        />

        <ActivityTimelineList
          :items="currentList"
          v-model:selected-ids="selectedIds"
          :focused-item-id="focusedItemId"
          :route-index-map="routeIndexMap"
          :applying-item-id="applyingItemId"
          :unapplying-item-id="unapplyingItemId"
          :deleting-item-id="deletingItemId"
          :uploading-photo-item-id="uploadingPhotoItemId"
          @focus="selectItem"
          @apply="applySingleItem"
          @unapply="unapplySingleItem"
          @edit="openEditModal"
          @delete="deleteSingleItem"
          @attach-photo="triggerDirectPhotoUpload"
          @open-photo="openPhotoLightbox"
          @go-to-journal="goToJournal"
        />
      </div>

      <!-- 우측 메인 영역: 전체 경로 Map -->
      <div class="flex-1 min-w-0 w-full min-h-[500px] lg:h-[calc(100vh-270px)] sticky top-4">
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
            <div class="h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col items-center justify-center text-slate-400">
              <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
              <p class="text-xs font-medium">지도 컴포넌트를 불러오는 중입니다...</p>
            </div>
          </template>
        </ClientOnly>
      </div>
    </div>

    <!-- 2. 메시지 · 지출 기록 탭 (WhatsApp, 카드/Pay, 수동 기록) -->
    <div v-else-if="activeTab === 'messages'" class="space-y-4">
      <ActivityBulkActionBar
        :total-count="currentList.length"
        :selected-count="selectedIds.length"
        :is-all-selected="isAllSelected"
        :is-applying="isApplying"
        :is-unapplying="isUnapplying"
        :is-deleting="isDeleting"
        @toggle-select-all="toggleSelectAll"
        @apply-selected="applySelectedToJournal"
        @unapply-selected="unapplySelectedFromJournal"
        @delete-selected="deleteSelectedItems"
      />

      <ActivityMessageList
        :items="currentList"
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
    </div>

    <!-- 3. 웹 브라우징 기록 탭 -->
    <div v-else class="space-y-4">
      <ActivityBulkActionBar
        :total-count="currentList.length"
        :selected-count="selectedIds.length"
        :is-all-selected="isAllSelected"
        :is-applying="isApplying"
        :is-unapplying="isUnapplying"
        :is-deleting="isDeleting"
        @toggle-select-all="toggleSelectAll"
        @apply-selected="applySelectedToJournal"
        @unapply-selected="unapplySelectedFromJournal"
        @delete-selected="deleteSelectedItems"
      />

      <ActivityBrowseList
        :items="currentList"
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
    </div>

    <!-- 활동 정보 수정 팝업 모달 -->
    <EditEventModal
      :is-open="isEditModalOpen"
      :event-data="editingItem"
      @close="isEditModalOpen = false"
      @updated="onItemUpdated"
    />

    <!-- 직접 사진 첨부용 숨겨진 파일 입력 -->
    <input
      ref="directPhotoInputRef"
      type="file"
      multiple
      accept="image/jpeg,image/png,image/webp,image/gif"
      class="hidden"
      @change="handleDirectPhotoSelected"
    />

    <!-- EXIF 기반 사진 자동 매칭 업로드 모달 -->
    <ActivityPhotoAutoUploadModal
      :is-open="isPhotoUploadModalOpen"
      :current-date="effectiveDate"
      :events="currentList"
      @close="isPhotoUploadModalOpen = false"
      @uploaded="refresh"
    />

    <!-- 사진 라이트박스 뷰어 모달 -->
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
import type {
  ActivitiesApiResponse,
  EventPhoto,
  RefinedTimelineEvent,
  RelaySyncResponse,
  RouteNodeBadgeInfo
} from '#shared/types/domain';
import { getNodeColorInfo } from '~/utils/nodeColor';

const route = useRoute();
const router = useRouter();
const { currentColor } = useActivityTheme();
const { notifySuccess, notifyError, confirmAction } = useAppFeedback();
const { selectedDate: sharedDate, setDate: setSharedDate } = useSelectedDate();

// 활동 내역(목록 + 지도) 공간을 넓게 확보하기 위해 좌/우 패널 기본 닫힘 (Ctrl+B / Ctrl+Alt+B로 열기 가능)
usePagePanels({ left: false, right: false });

const initialTab = route.query.tab === 'messages' || route.query.tab === 'browse' ? route.query.tab : 'timeline';
const activeTab = ref<'timeline' | 'messages' | 'browse'>(initialTab);

watch(
  () => route.query.tab,
  (newTab) => {
    const resolved = newTab === 'messages' || newTab === 'browse' ? newTab : 'timeline';
    if (resolved !== activeTab.value) {
      activeTab.value = resolved;
      focusedItemId.value = null;
      selectedIds.value = [];
    }
  }
);
const showAllDates = ref(route.query.date === 'all');
const queryDate = computed(() => (showAllDates.value ? '' : sharedDate.value));

// 상단 공통 헤더에서 날짜를 변경하면 자동으로 단일 날짜 필터 모드로 전환
watch(sharedDate, () => {
  showAllDates.value = false;
});

const onlyUnreflected = ref(false);
const sortOrder = ref<'asc' | 'desc'>('asc');
const selectedUserId = ref('all');

const selectedIds = ref<string[]>([]);
const focusedItemId = ref<string | null>(null);

const isApplying = ref(false);
const applyingItemId = ref<string | null>(null);
const isUnapplying = ref(false);
const unapplyingItemId = ref<string | null>(null);
const deletingItemId = ref<string | null>(null);
const isDeleting = ref(false);
const isSyncingRelay = ref(false);

const { data, pending, refresh } = await useFetch<ActivitiesApiResponse>(() => '/api/activities', {
  query: {
    type: activeTab,
    date: queryDate,
    today: () => dayjs().format('YYYY-MM-DD'),
    unreflected: onlyUnreflected,
    sort: sortOrder,
    userId: selectedUserId
  },
  watch: [activeTab, queryDate, onlyUnreflected, sortOrder, selectedUserId]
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

const triggerRelaySync = async () => {
  isSyncingRelay.value = true;
  try {
    const res = await $fetch<RelaySyncResponse>('/api/sync/relay', {
      method: 'POST'
    });
    notifySuccess('GPS 동기화 완료', res.message);
    if (res.totalPoints > 0) {
      showAllDates.value = false;
      setSharedDate(dayjs().format('YYYY-MM-DD'));
    }
    await refresh();
  } catch (err) {
    notifyError('GPS 동기화 실패', getErrorMessage(err, '서버 연결 오류'));
  } finally {
    isSyncingRelay.value = false;
  }
};

const currentList = computed<RefinedTimelineEvent[]>(() => {
  const list = (data.value?.activities || []).slice();
  return list.sort((a, b) => {
    const timeA = new Date(a.timestamp).getTime();
    const timeB = new Date(b.timestamp).getTime();
    return sortOrder.value === 'asc' ? timeA - timeB : timeB - timeA;
  });
});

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
    if (activeTab.value === 'timeline') {
      selectedIds.value = longStayVisitList.value.map(item => item.id);
    }
  },
  { immediate: true }
);

const changeTab = (tab: 'timeline' | 'messages' | 'browse') => {
  activeTab.value = tab;
  focusedItemId.value = null;
  selectedIds.value = tab === 'timeline' ? longStayVisitList.value.map(item => item.id) : [];
  router.replace({ query: { ...route.query, tab: tab === 'timeline' ? undefined : tab } });
};

const routeIndexMap = computed(() => {
  const map = new Map<string, RouteNodeBadgeInfo>();

  const groups = new Map<string, RefinedTimelineEvent[]>();
  for (const item of currentList.value) {
    const lat = typeof item.lat === 'number' ? item.lat : Number(item.lat);
    const lng = typeof item.lng === 'number' ? item.lng : Number(item.lng);
    if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
      const dateKey = item.journal_date || (item.timestamp ? item.timestamp.split('T')[0] : '');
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
  if (currentList.value.length === 0) return false;
  return currentList.value.every(item => selectedIds.value.includes(item.id));
});

const toggleSelectAll = () => {
  selectedIds.value = isAllSelected.value ? [] : currentList.value.map(item => item.id);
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

// 사진 직접 첨부 / EXIF 자동 매칭 / 라이트박스
const isPhotoUploadModalOpen = ref(false);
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
</script>

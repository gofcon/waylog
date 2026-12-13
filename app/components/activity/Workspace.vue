<template>
  <div :class="mode === 'timeline' ? 'h-full overflow-hidden p-2 sm:p-3 flex flex-col' : ''">
    <!-- Left 패널 콘텐츠 (v1.1.0 WaylogLeftPanel로 Teleport) -->
    <ClientOnly>
      <Teleport v-if="leftTarget" :to="leftTarget">
        <div
          :class="mode === 'timeline' ? 'h-full flex flex-col overflow-hidden p-3 gap-3' : 'p-3 space-y-3'"
        >
        <!-- 좌측 상단 타이틀 + 핵심 동기화 버튼 -->
        <div class="shrink-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3 shadow-xs space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <div
                :class="[
                  'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                  mode === 'timeline'
                    ? 'bg-gof-50 dark:bg-gof-900/70 text-gof-700 dark:text-gof-300'
                    : mode === 'messages'
                      ? 'bg-primary-50 dark:bg-primary-950/70 text-primary-700 dark:text-primary-400'
                      : 'bg-gof-50 dark:bg-gof-900/70 text-gof-700 dark:text-gof-300'
                ]"
              >
                <UIcon
                  :name="mode === 'timeline' ? 'i-lucide-map-pin' : mode === 'messages' ? 'i-lucide-message-circle' : 'i-lucide-globe'"
                  class="text-sm"
                />
              </div>
              <h1 class="text-sm font-bold text-zinc-800 dark:text-zinc-100 truncate">
                {{ mode === 'timeline' ? '위치 / 이동 타임라인' : mode === 'messages' ? '메시지 · 지출' : '웹 브라우징' }}
              </h1>
            </div>

            <div v-if="mode === 'timeline'" class="flex items-center gap-1 shrink-0">
              <UButton
                color="primary"
                variant="solid"
                size="xs"
                class="h-7"
                icon="i-lucide-satellite"
                :loading="isSyncingRelay"
                @click="triggerRelaySync()"
                title="새로 쌓인 GPS 좌표를 동기화합니다"
              >
                GPS 동기화
              </UButton>

              <UDropdownMenu :items="timelineSyncMenuItems">
                <UButton
                  color="neutral"
                  variant="outline"
                  size="xs"
                  class="h-7 w-7 justify-center"
                  icon="i-lucide-ellipsis-vertical"
                  square
                  aria-label="추가 GPS 동기화"
                  title="날짜별 GPS · 전체 재동기화"
                />
              </UDropdownMenu>
            </div>

            <div v-else-if="mode === 'messages'" class="flex items-center gap-1 shrink-0">
              <UButton
                color="primary"
                variant="solid"
                size="xs"
                class="h-7"
                icon="i-lucide-cloud-download"
                :loading="isSyncingExpenseRelay"
                @click="triggerExpenseRelaySync"
                title="OCI 24시 중계기에 쌓인 카드/Pay 결제 푸시 내역을 동기화합니다"
              >
                결제 동기화
              </UButton>
            </div>

            <div v-else class="flex items-center gap-1 shrink-0">
              <UButton
                color="primary"
                variant="solid"
                size="xs"
                class="h-7"
                icon="i-lucide-refresh-cw"
                :loading="isSyncingChrome"
                @click="triggerChromeSync"
                :title="`상단 선택 날짜(${sharedDate})의 Chrome 방문 기록을 동기화합니다`"
              >
                웹 기록 동기화
              </UButton>
            </div>
          </div>

          <!-- 컴팩트 필터 · 사진 첨부 행 -->
          <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
            <select
              v-if="(data?.familyMembers || []).length > 0"
              v-model="selectedUserId"
              class="flex-1 min-w-[100px] h-7 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-md px-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
            >
              <option value="all">전체 구성원</option>
              <option
                v-for="member in (data?.familyMembers || [])"
                :key="member.id"
                :value="member.id"
              >
                {{ member.name || member.email?.split('@')[0] }}
              </option>
              <option value="unassigned">미지정 기기</option>
            </select>

            <UButton
              :color="showAllDates ? 'neutral' : 'primary'"
              :variant="showAllDates ? 'outline' : 'soft'"
              size="xs"
              class="h-7"
              icon="i-lucide-calendar"
              @click="toggleAllDates"
              :title="showAllDates ? '선택 날짜만 보기' : '전체 날짜 보기'"
            >
              {{ showAllDates ? '전체' : '당일' }}
            </UButton>

            <UButton
              v-if="mode === 'timeline'"
              color="neutral"
              variant="outline"
              size="xs"
              class="h-7"
              icon="i-lucide-images"
              @click="isPhotoUploadModalOpen = true"
              title="사진 EXIF(GPS·촬영시각)를 분석해 타임라인 장소에 자동 첨부합니다"
            >
              사진 첨부
            </UButton>

            <UButton
              color="neutral"
              variant="outline"
              size="xs"
              class="h-7 w-7 justify-center"
              square
              :icon="sortOrder === 'asc' ? 'i-lucide-arrow-up-narrow-wide' : 'i-lucide-arrow-down-wide-narrow'"
              @click="toggleSortOrder"
              :title="sortOrder === 'asc' ? '시간순 (오름차순)' : '최신순 (내림차순)'"
            />
          </div>
        </div>

        <!-- 메시지 · 지출 / 웹 브라우징: 좌측에는 동기화·요약만 표시 (목록은 Main에 유지) -->
        <div
          v-if="mode === 'messages'"
          class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3.5 shadow-xs space-y-2 text-xs"
        >
          <div class="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
            <span>조회된 기록</span>
            <strong class="text-zinc-800 dark:text-zinc-100">{{ currentList.length }}건</strong>
          </div>
          <div class="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
            <span>총 지출 합계</span>
            <strong class="font-mono text-amber-700 dark:text-amber-300">{{ messageSummary.totalExpense.toLocaleString() }}원</strong>
          </div>
          <div class="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
            <span>출처 분포</span>
            <span class="font-semibold text-zinc-700 dark:text-zinc-200">
              WA {{ messageSummary.whatsappCount }} · 결제 {{ messageSummary.cardCount }} · 수동 {{ messageSummary.manualCount }}
            </span>
          </div>
          <div class="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
            <span>기준 날짜</span>
            <strong class="font-mono text-zinc-700 dark:text-zinc-200">{{ sharedDate }}</strong>
          </div>
          <p class="text-[11px] text-zinc-500 dark:text-zinc-400 pt-2 border-t border-zinc-100 dark:border-zinc-800 leading-relaxed">
            WhatsApp 메시지·사진과 카드/Pay 결제 내역을 검토해 일기에 반영합니다.
          </p>
        </div>

        <div
          v-else-if="mode === 'browse'"
          class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3.5 shadow-xs space-y-2 text-xs"
        >
          <div class="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
            <span>조회된 방문 기록</span>
            <strong class="text-zinc-800 dark:text-zinc-100">{{ currentList.length }}건</strong>
          </div>
          <div class="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
            <span>동기화 기준 날짜</span>
            <strong class="font-mono text-zinc-700 dark:text-zinc-200">{{ sharedDate }}</strong>
          </div>
          <p class="text-[11px] text-zinc-500 dark:text-zinc-400 pt-2 border-t border-zinc-100 dark:border-zinc-800 leading-relaxed">
            로컬 PC의 Chrome History 파일을 읽어 선택된 날짜의 방문 기록을 동기화합니다.
          </p>
        </div>

        <!-- 위치 / 이동 타임라인: 좌측 로딩/일괄작업/타임라인 목록 -->
        <template v-else>
          <div v-if="pending" class="py-12 text-center text-zinc-500 dark:text-zinc-400 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
            <UIcon name="i-lucide-loader" class="animate-spin text-xl mb-1.5" />
            <p class="text-xs font-medium">불러오는 중...</p>
          </div>

          <template v-else>
            <ActivityBulkActionBar
              class="shrink-0"
              compact
              show-long-stay-button
              show-unreflected-toggle
              :only-unreflected="onlyUnreflected"
              :total-count="currentList.length"
              :selected-count="selectedIds.length"
              :long-stay-count="longStayVisitList.length"
              :is-all-selected="isAllSelected"
              :is-applying="isApplying"
              :is-unapplying="isUnapplying"
              :is-deleting="isDeleting"
              @toggle-select-all="toggleSelectAll"
              @toggle-unreflected="onlyUnreflected = !onlyUnreflected"
              @select-long-stay="selectLongStayVisits"
              @apply-selected="applySelectedToJournal"
              @unapply-selected="unapplySelectedFromJournal"
              @delete-selected="deleteSelectedItems"
            />

            <UContextMenu :items="bulkContextMenuItems">
              <div class="flex-1 min-h-0 flex flex-col">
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
            </UContextMenu>
          </template>
        </template>
        </div>
      </Teleport>
    </ClientOnly>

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
          <div class="h-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl flex flex-col items-center justify-center text-zinc-500 dark:text-zinc-400">
            <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
            <p class="text-xs font-medium">지도 컴포넌트를 불러오는 중입니다...</p>
          </div>
        </template>
      </ClientOnly>
    </div>

    <!-- Main 영역 (메시지 · 지출): 전체 폭 목록 유지 -->
    <div v-else-if="mode === 'messages'" class="max-w-5xl mx-auto p-3 sm:p-5 lg:p-6 space-y-4">
      <div v-if="pending" class="py-16 text-center text-zinc-500 dark:text-zinc-400 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
        <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
        <p class="text-sm font-medium">메시지·지출 기록을 불러오는 중입니다...</p>
      </div>

      <template v-else>
        <ActivityBulkActionBar
          show-unreflected-toggle
          :only-unreflected="onlyUnreflected"
          :total-count="currentList.length"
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
        />

        <UContextMenu :items="bulkContextMenuItems">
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
        </UContextMenu>
      </template>
    </div>

    <!-- Main 영역 (웹 브라우징): 방문 기록 목록 유지 -->
    <div v-else class="max-w-5xl mx-auto p-3 sm:p-5 lg:p-6 space-y-4">
      <div v-if="pending" class="py-16 text-center text-zinc-500 dark:text-zinc-400 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
        <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
        <p class="text-sm font-medium">방문 기록을 불러오는 중입니다...</p>
      </div>

      <template v-else>
        <ActivityBulkActionBar
          show-unreflected-toggle
          :only-unreflected="onlyUnreflected"
          :total-count="currentList.length"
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
        />

        <UContextMenu :items="bulkContextMenuItems">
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

    <ActivityPhotoAutoUploadModal
      :is-open="isPhotoUploadModalOpen"
      :current-date="effectiveDate"
      :events="currentList"
      @close="isPhotoUploadModalOpen = false"
      @uploaded="refresh"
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
import type { ContextMenuItem, DropdownMenuItem } from '@nuxt/ui';
import type {
  ActivitiesApiResponse,
  EventPhoto,
  RefinedTimelineEvent,
  RelaySyncResponse,
  RouteNodeBadgeInfo
} from '#shared/types/domain';
import { getNodeColorInfo } from '~/utils/nodeColor';

const props = defineProps<{
  mode: 'timeline' | 'messages' | 'browse';
}>();

const route = useRoute();
const router = useRouter();
const { leftTarget } = usePanelTargets();
const { currentColor } = useActivityTheme();
const { notifySuccess, notifyError, confirmAction } = useAppFeedback();
const { selectedDate: sharedDate, setDate: setSharedDate } = useSelectedDate();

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

const selectedIds = ref<string[]>([]);
const focusedItemId = ref<string | null>(null);

const isApplying = ref(false);
const applyingItemId = ref<string | null>(null);
const isUnapplying = ref(false);
const unapplyingItemId = ref<string | null>(null);
const deletingItemId = ref<string | null>(null);
const isDeleting = ref(false);
const isSyncingRelay = ref(false);
const isSyncingChrome = ref(false);
const isSyncingExpenseRelay = ref(false);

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

const triggerRelaySync = async (options?: { fullSync?: boolean; date?: string }) => {
  if (options?.fullSync) {
    const confirmed = await confirmAction({
      title: '전체 GPS 재동기화',
      message: '수집된 전체 위치 데이터를 처음부터 분할 재동기화할까요?\n이미 등록된 항목은 중복 저장되지 않고 건너뜁니다.',
      confirmLabel: '전체 재동기화'
    });
    if (!confirmed) return;
  }

  isSyncingRelay.value = true;
  try {
    const res = await $fetch<RelaySyncResponse>('/api/sync/relay', {
      method: 'POST',
      body: {
        fullSync: Boolean(options?.fullSync),
        date: options?.date || undefined
      }
    });
    notifySuccess('GPS 동기화 완료', res.message);
    if (options?.date) {
      showAllDates.value = false;
      setSharedDate(options.date);
    } else if (res.totalPoints > 0 && !options?.fullSync) {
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

const triggerChromeSync = async () => {
  isSyncingChrome.value = true;
  try {
    const targetDate = sharedDate.value || dayjs().format('YYYY-MM-DD');
    const res = await $fetch<{ success: boolean; message: string; importedCount?: number }>('/api/sync/chrome', {
      method: 'POST',
      body: { date: targetDate }
    });
    if (res.success) {
      notifySuccess('웹 기록 동기화 완료', res.message);
      await refresh();
    } else {
      notifyError('웹 기록 동기화 실패', res.message);
    }
  } catch (err) {
    notifyError('웹 기록 동기화 실패', getErrorMessage(err, 'Chrome 동기화 오류'));
  } finally {
    isSyncingChrome.value = false;
  }
};

const triggerExpenseRelaySync = async () => {
  isSyncingExpenseRelay.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/sync/expense-relay', {
      method: 'POST'
    });
    notifySuccess('결제 푸시 동기화 완료', res.message);
    await refresh();
  } catch (err) {
    notifyError('결제 푸시 동기화 실패', getErrorMessage(err, 'OCI 결제 중계기 연결 오류'));
  } finally {
    isSyncingExpenseRelay.value = false;
  }
};

const triggerTimelineStorageSync = async (options?: { date?: string; days?: number }) => {
  isSyncingRelay.value = true;
  try {
    const res = await $fetch<{
      success: boolean;
      importedCount: number;
      skippedCount: number;
      message: string;
    }>('/api/sync/timeline-storage', {
      method: 'POST',
      body: {
        date: options?.date || undefined,
        days: options?.days || undefined,
        limit: 150
      }
    });
    notifySuccess('타임라인 저장소 동기화 완료', res.message);
    await refresh();
  } catch (err) {
    notifyError('타임라인 저장소 동기화 실패', getErrorMessage(err, '저장소 연결 오류'));
  } finally {
    isSyncingRelay.value = false;
  }
};

const timelineSyncMenuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: `선택 날짜(${sharedDate.value}) GPS 동기화`,
      icon: 'i-lucide-calendar-search',
      onSelect: () => triggerRelaySync({ date: sharedDate.value })
    },
    {
      label: '전체 GPS 재동기화',
      icon: 'i-lucide-history',
      onSelect: () => triggerRelaySync({ fullSync: true })
    }
  ],
  [
    {
      label: `저장소 타임라인 동기화 (${sharedDate.value})`,
      icon: 'i-lucide-hard-drive-download',
      onSelect: () => triggerTimelineStorageSync({ date: sharedDate.value })
    },
    {
      label: '저장소 타임라인 최근 7일 동기화',
      icon: 'i-lucide-cloud-download',
      onSelect: () => triggerTimelineStorageSync({ days: 7 })
    }
  ]
]);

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
    }
  ],
  [
    {
      label: '선택 항목 삭제',
      icon: 'i-lucide-trash-2',
      color: 'error',
      disabled: selectedIds.value.length === 0 || isDeleting.value,
      onSelect: () => deleteSelectedItems()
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

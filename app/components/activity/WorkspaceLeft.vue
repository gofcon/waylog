<template>
  <div class="h-full flex flex-col overflow-hidden p-3 gap-2.5">
    <!-- 공통 상단 헤더 -->
    <div class="shrink-0 pb-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
      <IconText
        as="h2"
        :icon="mode === 'timeline' ? 'i-lucide-map-pin' : mode === 'messages' ? 'i-lucide-message-circle' : 'i-lucide-globe'"
        icon-class="text-gof-600 dark:text-gof-300"
        class="text-sm font-bold text-zinc-800 dark:text-zinc-100"
      >
        {{ mode === 'timeline' ? '장소 내역' : mode === 'messages' ? '메시지 · 지출' : '웹 브라우징' }}
      </IconText>

      <span class="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
        {{ displayedList.length }}건
      </span>
    </div>

    <!-- 1. 장소 메뉴: 일괄 작업 바 + 타임라인 목록 -->
    <template v-if="mode === 'timeline'">
      <div v-if="pending" class="py-12 text-center text-zinc-500 dark:text-zinc-400">
        <UIcon name="i-lucide-loader" class="animate-spin text-xl mb-1.5" />
        <p class="text-xs font-medium">
          불러오는 중...
        </p>
      </div>

      <template v-else>
        <ActivityBulkActionBar
          class="shrink-0"
          compact
          show-long-stay-button
          v-model:selected-user-id="selectedUserId"
          :family-members="data?.familyMembers"
          :only-unreflected="onlyUnreflected"
          :sort-order="sortOrder"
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
          @set-sort-order="sortOrder = $event"
        />

        <UContextMenu :items="bulkContextMenuItems">
          <div class="flex-1 min-h-0 flex flex-col">
            <ActivityTimelineList
              v-model:selected-ids="selectedIds"
              :items="currentList"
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

    <!-- 2. 메시지 · 지출 메뉴: 지출 요약 + 출처 필터 -->
    <template v-else-if="mode === 'messages'">
      <section class="shrink-0 pb-3 border-b border-zinc-200 dark:border-zinc-800 space-y-1.5">
        <div class="flex items-baseline justify-between gap-2">
          <span class="text-xs text-zinc-500 dark:text-zinc-400">총 지출 합계</span>
          <strong class="text-base font-extrabold font-mono text-amber-700 dark:text-amber-300 tabular-nums">
            {{ messageSummary.totalExpense.toLocaleString() }}원
          </strong>
        </div>
        <div class="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span>조회 기준</span>
          <span class="font-mono text-zinc-700 dark:text-zinc-200">
            {{ showAllDates ? '전체 기간' : sharedDate }}
          </span>
        </div>
      </section>

      <section class="flex-1 min-h-0 overflow-y-auto space-y-1">
        <h3 class="px-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          출처별 필터
        </h3>

        <button
          v-for="filter in messageSourceFilters"
          :key="filter.id"
          type="button"
          :class="[
            'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
            selectedMessageSource === filter.id
              ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 font-bold'
              : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
          ]"
          @click="selectedMessageSource = filter.id"
        >
          <IconText
            :icon="filter.icon"
            :label="filter.label"
            :icon-class="selectedMessageSource === filter.id ? 'text-primary-600 dark:text-primary-400' : filter.iconClass"
          />
          <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
            {{ filter.count }}
          </span>
        </button>
      </section>
    </template>

    <!-- 3. 웹 브라우징 메뉴: 도메인별 묶음 필터 -->
    <template v-else>
      <div class="shrink-0 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 px-1">
        <span class="font-bold uppercase tracking-wider text-[11px] text-zinc-400 dark:text-zinc-500">
          도메인별 묶음
        </span>
        <span class="font-mono tabular-nums">
          {{ browseDomains.length }}개 사이트
        </span>
      </div>

      <section class="flex-1 min-h-0 overflow-y-auto space-y-0.5 pr-0.5 custom-scrollbar">
        <button
          type="button"
          :class="[
            'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
            selectedBrowseDomain === 'all'
              ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 font-bold'
              : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
          ]"
          @click="selectedBrowseDomain = 'all'"
        >
          <IconText
            icon="i-lucide-layers"
            label="전체 도메인"
            :icon-class="selectedBrowseDomain === 'all' ? 'text-primary-600 dark:text-primary-400' : 'text-zinc-500 dark:text-zinc-400'"
          />
          <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
            {{ currentList.length }}
          </span>
        </button>

        <div
          v-if="!pending && browseDomains.length === 0"
          class="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400"
        >
          방문한 도메인 기록이 없습니다.
        </div>

        <button
          v-for="item in browseDomains"
          :key="item.domain"
          type="button"
          :class="[
            'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
            selectedBrowseDomain === item.domain
              ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 font-bold'
              : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
          ]"
          :title="item.domain"
          @click="selectedBrowseDomain = item.domain"
        >
          <IconText
            icon="i-lucide-globe"
            :label="item.domain"
            :icon-class="selectedBrowseDomain === item.domain ? 'text-primary-600 dark:text-primary-400' : 'text-gof-500 dark:text-gof-400'"
          />
          <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
            {{ item.count }}
          </span>
        </button>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import {
  ACTIVITY_WORKSPACE_KEY,
  type ActivityMessageSourceFilter
} from '~/utils/activityWorkspaceContext';

const ctx = inject(ACTIVITY_WORKSPACE_KEY);
if (!ctx) {
  throw new Error('ActivityWorkspaceLeft는 ActivityWorkspace 내부에서 사용해야 합니다.');
}

const {
  mode,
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
} = ctx;

const messageSourceFilters = computed<Array<{
  id: ActivityMessageSourceFilter;
  label: string;
  icon: string;
  iconClass: string;
  count: number;
}>>(() => [
  {
    id: 'all',
    label: '전체 기록',
    icon: 'i-lucide-layers',
    iconClass: 'text-zinc-500 dark:text-zinc-400',
    count: currentList.value.length
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    icon: 'i-lucide-message-circle',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    count: messageSummary.value.whatsappCount
  },
  {
    id: 'card',
    label: '카드 · Pay 결제',
    icon: 'i-lucide-credit-card',
    iconClass: 'text-amber-600 dark:text-amber-400',
    count: messageSummary.value.cardCount
  },
  {
    id: 'manual',
    label: '수동 기록',
    icon: 'i-lucide-pen-line',
    iconClass: 'text-gof-600 dark:text-gof-300',
    count: messageSummary.value.manualCount
  }
]);
</script>

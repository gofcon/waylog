<template>
  <div class="h-full flex flex-col overflow-hidden p-3 gap-2.5">
    <!-- 우측 패널 헤더: 장소 내역 타이틀 + 사진 첨부 -->
    <div class="shrink-0 pb-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
      <IconText
        as="h2"
        icon="i-lucide-map-pin"
        icon-class="text-gof-600 dark:text-gof-300"
        class="text-sm font-bold text-zinc-800 dark:text-zinc-100"
      >
        장소 내역
      </IconText>

      <div class="flex items-center gap-1.5 shrink-0">
        <span class="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
          {{ currentList.length }}건
        </span>
        <UButton
          color="neutral"
          variant="outline"
          size="xs"
          class="h-7"
          icon="i-lucide-images"
          title="사진 EXIF(GPS·촬영시각)를 분석해 타임라인 장소에 자동 첨부합니다"
          @click="isPhotoUploadModalOpen = true"
        >
          사진 첨부
        </UButton>
      </div>
    </div>

    <!-- 로딩 상태 -->
    <div v-if="pending" class="py-12 text-center text-zinc-500 dark:text-zinc-400">
      <UIcon name="i-lucide-loader" class="animate-spin text-xl mb-1.5" />
      <p class="text-xs font-medium">
        불러오는 중...
      </p>
    </div>

    <!-- 일괄 작업 바 + 타임라인 목록 -->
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
  </div>
</template>

<script setup lang="ts">
import { ACTIVITY_WORKSPACE_KEY } from '~/utils/activityWorkspaceContext';

const ctx = inject(ACTIVITY_WORKSPACE_KEY);
if (!ctx) {
  throw new Error('ActivityWorkspaceRight는 ActivityWorkspace 내부에서 사용해야 합니다.');
}

const {
  pending,
  currentList,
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
  isPhotoUploadModalOpen,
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
</script>

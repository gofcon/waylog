<template>
  <div>
    <!-- Left 패널: 지출 요약 + 출처별 필터 -->
    <AppPanelTeleport to="left">
      <ActivitySidebar
        icon="i-lucide-message-circle"
        :title="$t('activity.sidebar.titleMessages')"
        :count="displayedList.length"
      >
        <!-- 화면 고유 지표만 요약 (날짜 범위는 헤더에 이미 표시) -->
        <section class="shrink-0 pb-2.5 border-b border-default flex items-baseline justify-between gap-2">
          <span class="text-xs text-muted">{{ $t('activity.sidebar.totalExpense') }}</span>
          <strong class="text-base font-extrabold font-mono text-warning tabular-nums">
            {{ $t('activity.sidebar.currencyAmount', { amount: f.number(messageSummary.totalExpense) }) }}
          </strong>
        </section>

        <ActivityFilterList
          v-model="selectedMessageSource"
          scrollable
          :title="$t('activity.sidebar.sourceFilter')"
          :items="sourceFilterItems"
        />
      </ActivitySidebar>
    </AppPanelTeleport>

    <!-- Main 영역: 메시지 · 지출 목록 -->
    <UContainer as="section" class="max-w-5xl mx-auto p-3 lg:p-6 space-y-3">
      <GLoading
        v-if="pending"
        class="py-16"
        :label="$t('activity.workspace.loadingMessages')"
      />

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
          show-node-link-action
          :is-linking-nodes="isLinkingNodes"
          @link-nodes="linkNodesForCurrentDate"
          @toggle-select-all="toggleSelectAll"
          @toggle-unreflected="onlyUnreflected = !onlyUnreflected"
          @apply-selected="applySelectedToJournal"
          @unapply-selected="unapplySelectedFromJournal"
          @delete-selected="deleteSelectedItems"
          @set-sort-order="sortOrder = $event"
        />

        <UContextMenu :items="bulkContextMenuItems">
          <ActivityMessageList
            v-model:selected-ids="selectedIds"
            :show-owner="hasMultipleMembers"
            :items="displayedList"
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
    </UContainer>

    <ActivityActionDialogs :actions="actions" />
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  auth: true,
  panels: {
    left: { open: true, teleport: true, size: 280, minSize: 220, maxSize: 380 },
    right: false
  }
})

const f = useFormat()

const feed = useActivityFeed('messages')
const { data, pending, currentList, onlyUnreflected, sortOrder, selectedUserId } = feed

const { selectedMessageSource, messageSummary, displayedList, sourceFilterItems } = useMessageSourceFilter(currentList)

// 구성원이 둘 이상이면 기록마다 주인 배지 (개인 색)
const hasMultipleMembers = computed(() => (data.value?.familyMembers?.length ?? 0) > 1)

const actions = useActivityActions(feed, displayedList)
const {
  selectedIds,
  isAllSelected,
  toggleSelectAll,
  isApplying,
  applyingItemId,
  isUnapplying,
  unapplyingItemId,
  isDeleting,
  deletingItemId,
  uploadingPhotoItemId,
  applySingleItem,
  applySelectedToJournal,
  unapplySingleItem,
  unapplySelectedFromJournal,
  deleteSingleItem,
  deleteSelectedItems,
  openEditModal,
  triggerDirectPhotoUpload,
  openPhotoLightbox,
  isLinkingNodes,
  linkNodesForCurrentDate,
  goToJournal,
  bulkContextMenuItems
} = actions
</script>

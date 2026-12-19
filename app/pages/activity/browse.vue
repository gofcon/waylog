<template>
  <div>
    <!-- Left 패널: 도메인별 묶음 필터 -->
    <AppPanelTeleport to="left">
      <ActivitySidebar
        icon="i-lucide-globe"
        :title="$t('activity.sidebar.titleBrowse')"
        :count="displayedList.length"
      >
        <ActivityFilterList
          v-model="selectedBrowseDomain"
          scrollable
          :title="$t('activity.sidebar.domainGroup')"
          :meta="$t('activity.sidebar.siteCount', { count: browseDomains.length })"
          :items="domainFilterItems"
          :empty-text="!pending && browseDomains.length === 0 ? $t('activity.sidebar.emptyDomains') : undefined"
        />
      </ActivitySidebar>
    </AppPanelTeleport>

    <!-- Main 영역: 방문 기록 목록 -->
    <UContainer as="section" class="max-w-5xl mx-auto p-3 lg:p-6 space-y-3">
      <GLoading
        v-if="pending"
        class="py-16"
        :label="$t('activity.workspace.loadingBrowse')"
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
          @toggle-select-all="toggleSelectAll"
          @toggle-unreflected="onlyUnreflected = !onlyUnreflected"
          @apply-selected="applySelectedToJournal"
          @unapply-selected="unapplySelectedFromJournal"
          @delete-selected="deleteSelectedItems"
          @set-sort-order="sortOrder = $event"
        />

        <UContextMenu :items="bulkContextMenuItems">
          <ActivityBrowseList
            v-model:selected-ids="selectedIds"
            :show-owner="hasMultipleMembers"
            :items="displayedList"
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

const feed = useActivityFeed('browse')
const { data, pending, currentList, onlyUnreflected, sortOrder, selectedUserId } = feed

const { selectedBrowseDomain, browseDomains, displayedList, domainFilterItems } = useBrowseDomainFilter(currentList)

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
  applySingleItem,
  applySelectedToJournal,
  unapplySingleItem,
  unapplySelectedFromJournal,
  deleteSingleItem,
  deleteSelectedItems,
  openEditModal,
  goToJournal,
  bulkContextMenuItems
} = actions
</script>

<template>
  <div class="h-full overflow-hidden flex flex-col">
    <!-- Left 패널: 일괄 작업 바 + 방문 · 이동 목록 -->
    <AppPanelTeleport to="left">
      <ActivitySidebar
        icon="i-lucide-map-pin"
        :title="$t('activity.sidebar.titleLocation')"
        :count="currentList.length"
      >
        <GLoading
          v-if="pending"
          size="sm"
          class="py-12"
          :label="$t('activity.sidebar.loading')"
        />

        <template v-else>
          <ActivityBulkActionBar
            v-model:selected-user-id="selectedUserId"
            class="shrink-0"
            compact
            show-long-stay-button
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
            show-node-link-action
            :is-linking-nodes="isLinkingNodes"
            @link-nodes="linkNodesForCurrentDate"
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
      </ActivitySidebar>
    </AppPanelTeleport>

    <!-- Main 영역: 지도 / 고도 차트 전환 -->
    <section class="flex-1 min-h-0 w-full flex flex-col">
      <div class="shrink-0 px-3 pt-2 border-b border-default flex items-center justify-between gap-2">
        <UTabs
          v-model="viewMode"
          :items="viewModeItems"
          :content="false"
          size="xs"
          variant="link"
        />
      </div>

      <div class="flex-1 min-h-0 w-full">
        <ClientOnly v-if="viewMode === 'map'">
          <ActivityRouteMap
            :items="currentList"
            :selected-id="focusedItemId"
            @select="handleMapSelect"
            @location-updated="handleLocationUpdated"
          />
          <template #fallback>
            <GLoading
              class="h-full py-0"
              :label="$t('activity.workspace.loadingMap')"
            />
          </template>
        </ClientOnly>

        <ActivityAltitudeChart
          v-else
          :date="queryDate"
          :from-date="queryFrom"
          :items="currentList"
          :selected-id="focusedItemId"
        />
      </div>
    </section>

    <ActivityActionDialogs :actions="actions" />
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  auth: true,
  panels: {
    left: { open: true, teleport: true, size: 380, minSize: 300, maxSize: 520, mobileSize: 'md' },
    right: false
  }
})

const { t } = useI18n()
const feed = useActivityFeed('timeline')
const { data, pending, currentList, onlyUnreflected, sortOrder, selectedUserId, queryDate, queryFrom } = feed

const viewMode = ref<'map' | 'altitude'>('map')
const viewModeItems = computed(() => [
  { label: t('activity.locationView.map'), value: 'map', icon: 'i-lucide-map' },
  { label: t('activity.locationView.altitude'), value: 'altitude', icon: 'i-lucide-mountain' }
])

// 장소 화면은 필터 없이 받은 목록 그대로 표시 · 선택
const actions = useActivityActions(feed, currentList)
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
  handleLocationUpdated,
  triggerDirectPhotoUpload,
  openPhotoLightbox,
  isLinkingNodes,
  linkNodesForCurrentDate,
  goToJournal,
  bulkContextMenuItems
} = actions

// 목록을 새로 받으면 15분 이상 머문 미반영 방문을 기본 선택
const {
  focusedItemId,
  longStayVisitList,
  routeIndexMap,
  selectLongStayVisits,
  selectItem,
  handleMapSelect
} = useTimelineRoute(currentList, { selectedIds })
</script>

<template>
  <div>
    <!-- Left 패널: 반영 상태 · 서비스 · 가져온 곳 필터 -->
    <AppPanelTeleport to="left">
      <ActivitySidebar
        icon="i-lucide-sparkles"
        :title="$t('activity.ai.title')"
        :count="displayedList.length"
        :hint="$t('activity.ai.description')"
      >
        <UButton
          block
          size="sm"
          color="primary"
          variant="soft"
          icon="i-lucide-file-up"
          @click="isImportOpen = true"
        >
          {{ $t('activity.ai.import.button') }}
        </UButton>
        <ActivityFilterList
          v-model="selectedReflect"
          :title="$t('activity.ai.reflectFilter')"
          :items="reflectFilterItems"
        />
        <ActivityFilterList
          v-model="selectedService"
          :title="$t('activity.ai.serviceFilter')"
          :items="serviceFilterItems"
        />
        <ActivityFilterList
          v-model="selectedOrigin"
          :title="$t('activity.ai.originFilter')"
          :items="originFilterItems"
        />
        <!-- 기록 있는 날짜: 가져온 대화는 지난 날짜에 흩어져 있으므로 바로 찾아가게 -->
        <ActivityFilterList
          :model-value="dateFilterValue"
          scrollable
          :title="$t('activity.ai.dateFilter')"
          :meta="String(dateFilterItems.length - 1)"
          :items="dateFilterItems"
          @update:model-value="onDateFilterSelect"
        />
      </ActivitySidebar>
    </AppPanelTeleport>

    <!-- Right 패널: 고른 기록의 질문 · 답변 (본문을 읽는 곳이라 main 보다 넓게) -->
    <AppPanelTeleport to="right">
      <ActivityAiDetail
        :show-owner="hasMultipleMembers"
        :item="focusedItem"
        :applying="applyingItemId === focusedItem?.id"
        :unapplying="unapplyingItemId === focusedItem?.id"
        @apply="applySingleItem"
        @unapply="unapplySingleItem"
        @edit="openEditModal"
        @go-to-journal="goToJournal"
      />
    </AppPanelTeleport>

    <!-- Main 영역: AI 사용 기록 목록 -->
    <UContainer as="section" class="max-w-5xl mx-auto p-3 lg:p-6 space-y-3">
      <GLoading
        v-if="pending"
        class="py-16"
        :label="$t('activity.ai.loading')"
      />

      <template v-else>
        <ActivityBulkActionBar
          v-model:selected-user-id="selectedUserId"
          compact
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
            v-model:selected-ids="selectedIds"
            :show-owner="hasMultipleMembers"
            compact
            :items="displayedList"
            :focused-item-id="focusedItemId"
            :applying-item-id="applyingItemId"
            :unapplying-item-id="unapplyingItemId"
            :deleting-item-id="deletingItemId"
            :uploading-photo-item-id="uploadingPhotoItemId"
            empty-icon="i-lucide-sparkles"
            :empty-title="$t('activity.ai.emptyTitle')"
            :empty-description="$t('activity.ai.emptyDesc')"
            @focus="focusItem"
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
    <ActivityAiImportModal v-model:open="isImportOpen" @imported="onImported" />
  </div>
</template>

<script setup lang="ts">
import type { RefinedTimelineEvent } from '#shared/types/domain'
import type { ActivityFilterItem } from '~/utils/activityTypes'

definePageMeta({
  auth: true,
  panels: {
    left: { open: true, teleport: true, size: 280, minSize: 220, maxSize: 380 },
    right: { open: true, teleport: true, size: 640, minSize: 400, maxSize: 960, mobileSize: 'md' }
  }
})

const feed = useActivityFeed('ai')
const { data, pending, refresh, currentList, onlyUnreflected, sortOrder, selectedUserId, showAllDates } = feed
const { t } = useI18n()
const { selectedDate, isRange, setDate } = useSelectedDate()

// 날짜 목록: 선택 = 전체 기간 또는 헤더의 단일 날짜 (구간이면 선택 표시 없음) — 사진 화면과 같은 방식
const dateFilterItems = computed<ActivityFilterItem[]>(() => {
  const counts = data.value?.dateCounts ?? {}
  const dates = data.value?.allDates ?? []
  return [
    {
      id: 'all',
      label: t('activity.ai.allDates'),
      icon: 'i-lucide-layers',
      count: dates.reduce((sum, date) => sum + (counts[date] ?? 0), 0)
    },
    ...dates.map(date => ({ id: date, label: date, icon: 'i-lucide-calendar', count: counts[date] ?? 0, mono: true }))
  ]
})
const dateFilterValue = computed(() => {
  if (showAllDates.value) return 'all'
  return isRange.value ? '' : selectedDate.value
})
const onDateFilterSelect = (id: string) => {
  if (id === 'all') {
    showAllDates.value = true
    return
  }
  setDate(id)
  showAllDates.value = false
}

const {
  selectedReflect,
  selectedService,
  selectedOrigin,
  displayedList,
  reflectFilterItems,
  serviceFilterItems,
  originFilterItems
} = useAiFilter(currentList)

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
  goToJournal,
  bulkContextMenuItems
} = actions

// 오른쪽에 보여줄 기록: 목록에서 고른 것, 없거나 필터로 사라지면 첫 기록
const focusedItemId = ref<string | null>(null)
const focusedItem = computed(() => displayedList.value.find(item => item.id === focusedItemId.value) ?? null)

watch(displayedList, (list) => {
  if (!list.some(item => item.id === focusedItemId.value)) {
    focusedItemId.value = list[0]?.id ?? null
  }
}, { immediate: true })

// 내보내기 가져오기: 끝나면 가져온 기간이 다 보이게 전체 기간으로
const isImportOpen = ref(false)
const onImported = () => {
  if (showAllDates.value) refresh()
  else showAllDates.value = true
}

// 모바일은 오른쪽 패널이 슬라이드로 열림 → 고르면 바로 열어 줌
const { isDesktop, rightOpen } = useAppPanels()
const focusItem = (item: RefinedTimelineEvent) => {
  focusedItemId.value = item.id
  if (!isDesktop.value) rightOpen.value = true
}
</script>

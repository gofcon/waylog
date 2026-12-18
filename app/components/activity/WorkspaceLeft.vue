<template>
  <!-- 장소 목록은 버튼이 많아 모바일 슬라이드오버를 넓게 씀 (main.css 의 data-mobile-panel 규칙, 임시: nuxtbase mobileSize 옵션 생기면 삭제) -->
  <div
    class="h-full flex flex-col overflow-hidden p-3 gap-2.5"
    :data-mobile-panel="mode === 'timeline' ? 'wide' : undefined"
  >
    <!-- 공통 상단 헤더 -->
    <ActivitySidebarHeader
      :icon="headerIcon"
      :title="headerTitle"
      :count="displayedList.length"
    />

    <!-- 1. 장소 메뉴: 일괄 작업 바 + 타임라인 목록 -->
    <template v-if="mode === 'timeline'">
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
    </template>

    <!-- 2. 메시지 · 지출 메뉴: 지출 요약 + 출처 필터 -->
    <template v-else-if="mode === 'messages'">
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
        :items="messageSourceFilters"
      />
    </template>

    <!-- 3. 웹 브라우징 메뉴: 도메인별 묶음 필터 -->
    <template v-else>
      <ActivityFilterList
        v-model="selectedBrowseDomain"
        scrollable
        :title="$t('activity.sidebar.domainGroup')"
        :meta="$t('activity.sidebar.siteCount', { count: browseDomains.length })"
        :items="browseDomainFilters"
        :empty-text="!pending && browseDomains.length === 0 ? $t('activity.sidebar.emptyDomains') : undefined"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import {
  ACTIVITY_WORKSPACE_KEY,
  type ActivityFilterItem,
  type ActivityMessageSourceFilter
} from '~/utils/activityWorkspaceContext'

const { t } = useI18n()
const f = useFormat()

const ctx = inject(ACTIVITY_WORKSPACE_KEY)
if (!ctx) {
  throw new Error('ActivityWorkspaceLeft는 ActivityWorkspace 내부에서 사용해야 합니다.')
}

const {
  mode,
  data,
  pending,
  currentList,
  displayedList,
  messageSummary,
  selectedMessageSource,
  browseDomains,
  selectedBrowseDomain,
  selectedUserId,
  sortOrder,
  onlyUnreflected,
  selectedIds,
  isLinkingNodes,
  linkNodesForCurrentDate,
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
} = ctx

const SIDEBAR_HEADERS = {
  timeline: { icon: 'i-lucide-map-pin', titleKey: 'activity.sidebar.titleLocation' },
  messages: { icon: 'i-lucide-message-circle', titleKey: 'activity.sidebar.titleMessages' },
  browse: { icon: 'i-lucide-globe', titleKey: 'activity.sidebar.titleBrowse' }
} as const

const headerIcon = computed(() => SIDEBAR_HEADERS[mode.value].icon)
const headerTitle = computed(() => t(SIDEBAR_HEADERS[mode.value].titleKey))

const browseDomainFilters = computed<ActivityFilterItem[]>(() => [
  {
    id: 'all',
    label: t('activity.sidebar.allDomains'),
    icon: 'i-lucide-layers',
    count: currentList.value.length
  },
  ...browseDomains.value.map(item => ({
    id: item.domain,
    label: item.domain,
    icon: 'i-lucide-globe',
    iconClass: 'text-gof-500 dark:text-gof-400',
    count: item.count,
    title: item.domain
  }))
])

const messageSourceFilters = computed<Array<ActivityFilterItem & { id: ActivityMessageSourceFilter }>>(() => [
  {
    id: 'all',
    label: t('activity.sidebar.sourceAll'),
    icon: 'i-lucide-layers',
    iconClass: 'text-muted',
    count: currentList.value.length
  },
  {
    id: 'telegram',
    label: t('activity.sidebar.sourceTelegram'),
    icon: MESSAGE_SOURCE_ICONS.telegram,
    iconClass: 'text-info-600 dark:text-info-400',
    count: messageSummary.value.telegramCount
  },
  {
    id: 'whatsapp',
    label: t('activity.sidebar.sourceWhatsapp'),
    icon: MESSAGE_SOURCE_ICONS.whatsapp,
    iconClass: 'text-primary-strong',
    count: messageSummary.value.whatsappCount
  },
  {
    id: 'card',
    label: t('activity.sidebar.sourceCard'),
    icon: 'i-lucide-credit-card',
    iconClass: 'text-warning-600 dark:text-warning-400',
    count: messageSummary.value.cardCount
  },
  {
    id: 'manual',
    label: t('activity.sidebar.sourceManual'),
    icon: 'i-lucide-pen-line',
    iconClass: 'text-gof-600 dark:text-gof-300',
    count: messageSummary.value.manualCount
  }
])
</script>

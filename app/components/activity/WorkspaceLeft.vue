<template>
  <div class="h-full flex flex-col overflow-hidden p-3 gap-2.5">
    <!-- 공통 상단 헤더 -->
    <div class="shrink-0 pb-2.5 border-b border-default flex items-center justify-between gap-2">
      <GIconText
        as="h2"
        :icon="mode === 'timeline' ? 'i-lucide-map-pin' : mode === 'messages' ? 'i-lucide-message-circle' : 'i-lucide-globe'"
        icon-class="text-gof-600 dark:text-gof-300"
        class="text-sm font-bold text-highlighted"
      >
        {{ mode === 'timeline' ? $t('activity.sidebar.titleLocation') : mode === 'messages' ? $t('activity.sidebar.titleMessages') : $t('activity.sidebar.titleBrowse') }}
      </GIconText>

      <span class="text-xs font-medium text-muted tabular-nums shrink-0">
        {{ $t('activity.sidebar.itemCount', { count: displayedList.length }) }}
      </span>
    </div>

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
      <section class="shrink-0 pb-3 border-b border-default space-y-1.5">
        <div class="flex items-baseline justify-between gap-2">
          <span class="text-xs text-muted">{{ $t('activity.sidebar.totalExpense') }}</span>
          <strong class="text-base font-extrabold font-mono text-warning-700 dark:text-warning-300 tabular-nums">
            {{ $t('activity.sidebar.currencyAmount', { amount: f.number(messageSummary.totalExpense) }) }}
          </strong>
        </div>
        <div class="flex items-center justify-between text-xs text-muted">
          <span>{{ $t('activity.sidebar.dateRange') }}</span>
          <span class="font-mono text-default">
            {{ showAllDates ? $t('activity.sidebar.allDates') : queryFrom ? `${queryFrom} ~ ${sharedDate}` : sharedDate }}
          </span>
        </div>
      </section>

      <section class="flex-1 min-h-0 overflow-y-auto space-y-1">
        <h3 class="px-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-dimmed">
          {{ $t('activity.sidebar.sourceFilter') }}
        </h3>

        <UButton
          v-for="filter in messageSourceFilters"
          :key="filter.id"
          variant="ghost"
          color="neutral"
          block
          :class="[
            'justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left font-normal',
            selectedMessageSource === filter.id
              ? 'bg-primary/10 text-primary-strong hover:bg-primary-50 dark:hover:bg-primary-950/60 font-bold'
              : 'text-toned hover:bg-elevated'
          ]"
          @click="selectedMessageSource = filter.id"
        >
          <GIconText
            :icon="filter.icon"
            :label="filter.label"
            :icon-class="selectedMessageSource === filter.id ? 'text-primary-strong' : filter.iconClass"
          />
          <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
            {{ filter.count }}
          </span>
        </UButton>
      </section>
    </template>

    <!-- 3. 웹 브라우징 메뉴: 도메인별 묶음 필터 -->
    <template v-else>
      <div class="shrink-0 flex items-center justify-between text-xs text-muted px-1">
        <span class="font-bold uppercase tracking-wider text-[11px] text-dimmed">
          {{ $t('activity.sidebar.domainGroup') }}
        </span>
        <span class="font-mono tabular-nums">
          {{ $t('activity.sidebar.siteCount', { count: browseDomains.length }) }}
        </span>
      </div>

      <section class="flex-1 min-h-0 overflow-y-auto space-y-0.5 pr-0.5 custom-scrollbar">
        <UButton
          variant="ghost"
          color="neutral"
          block
          :class="[
            'justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left font-normal',
            selectedBrowseDomain === 'all'
              ? 'bg-primary/10 text-primary-strong hover:bg-primary-50 dark:hover:bg-primary-950/60 font-bold'
              : 'text-toned hover:bg-elevated'
          ]"
          @click="selectedBrowseDomain = 'all'"
        >
          <GIconText
            icon="i-lucide-layers"
            :label="$t('activity.sidebar.allDomains')"
            :icon-class="selectedBrowseDomain === 'all' ? 'text-primary-strong' : 'text-muted'"
          />
          <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
            {{ currentList.length }}
          </span>
        </UButton>

        <div
          v-if="!pending && browseDomains.length === 0"
          class="py-8 text-center text-xs text-muted"
        >
          {{ $t('activity.sidebar.emptyDomains') }}
        </div>

        <UButton
          v-for="item in browseDomains"
          :key="item.domain"
          variant="ghost"
          color="neutral"
          block
          :class="[
            'justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left font-normal',
            selectedBrowseDomain === item.domain
              ? 'bg-primary/10 text-primary-strong hover:bg-primary-50 dark:hover:bg-primary-950/60 font-bold'
              : 'text-toned hover:bg-elevated'
          ]"
          :title="item.domain"
          @click="selectedBrowseDomain = item.domain"
        >
          <GIconText
            icon="i-lucide-globe"
            :label="item.domain"
            :icon-class="selectedBrowseDomain === item.domain ? 'text-primary-strong' : 'text-gof-500 dark:text-gof-400'"
          />
          <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
            {{ item.count }}
          </span>
        </UButton>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import {
  ACTIVITY_WORKSPACE_KEY,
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
  isLinkingNodes,
  linkNodesForCurrentDate,
  queryFrom,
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

const messageSourceFilters = computed<Array<{
  id: ActivityMessageSourceFilter
  label: string
  icon: string
  iconClass: string
  count: number
}>>(() => [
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

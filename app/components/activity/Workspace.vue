<template>
  <div :class="mode === 'timeline' ? 'h-full overflow-hidden flex flex-col' : ''">
    <!-- 페이지에서 직접 선언한 AppPanelTeleport 등의 슬롯 렌더링 -->
    <slot />

    <!-- Main 영역: 타임라인은 지도 풀뷰, 메시지·지출/웹 브라우징은 전체 폭 목록 -->
    <div v-if="mode === 'timeline'" class="flex-1 min-h-0 w-full">
      <ClientOnly>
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
    </div>

    <!-- Main 영역 (메시지 · 지출): 전체 폭 목록 유지 -->
    <div v-else-if="mode === 'messages'" class="max-w-5xl mx-auto p-3 lg:p-6 space-y-3">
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
    </div>

    <!-- Main 영역 (웹 브라우징): 방문 기록 목록 유지 -->
    <div v-else class="max-w-5xl mx-auto p-3 lg:p-6 space-y-3">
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
    >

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
import dayjs from 'dayjs'
import type { ContextMenuItem } from '@nuxt/ui'
import type {
  ActivitiesApiResponse,
  EventPhoto,
  RefinedTimelineEvent,
  RouteNodeBadgeInfo
} from '#shared/types/domain'
import { getNodeColorInfo } from '~/utils/nodeColor'
import {
  ACTIVITY_WORKSPACE_KEY,
  type ActivityMessageSourceFilter,
  type BrowseDomainSummary
} from '~/utils/activityWorkspaceContext'

const props = defineProps<{
  mode: 'timeline' | 'messages' | 'browse'
}>()

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { currentColor } = useActivityTheme()
const notify = useNotify()
const eventApi = useEventApi()
const confirm = useConfirm()
const { selectedDate: sharedDate, setDate: setSharedDate, rangeFrom, isRange } = useSelectedDate()
const { syncVersion } = useActivitySync()

const queryType = computed(() => props.mode)
const queryToday = computed(() => dayjs().format('YYYY-MM-DD'))
const showAllDates = ref(route.query.date === 'all')
const queryDate = computed(() => (showAllDates.value ? '' : sharedDate.value))
// 구간 조회: 시작일 (date 가 마지막 날)
const queryFrom = computed(() => (!showAllDates.value && isRange.value ? rangeFrom.value : ''))

watch([sharedDate, rangeFrom], () => {
  showAllDates.value = false
})

const onlyUnreflected = ref(false)
const sortOrder = ref<'asc' | 'desc'>('asc')
const selectedUserId = ref('all')
const selectedMessageSource = ref<ActivityMessageSourceFilter>('all')
const selectedBrowseDomain = ref('all')

const selectedIds = ref<string[]>([])
const focusedItemId = ref<string | null>(null)

const isApplying = ref(false)
const applyingItemId = ref<string | null>(null)
const isUnapplying = ref(false)
const unapplyingItemId = ref<string | null>(null)
const deletingItemId = ref<string | null>(null)
const isDeleting = ref(false)
const isLinkingNodes = ref(false)

const { data, pending, refresh } = useLazyFetch<ActivitiesApiResponse>(() => '/api/activities', {
  query: {
    type: queryType,
    date: queryDate,
    from: queryFrom,
    today: queryToday,
    unreflected: onlyUnreflected,
    sort: sortOrder,
    userId: selectedUserId
  },
  watch: [queryType, queryDate, queryFrom, onlyUnreflected, sortOrder, selectedUserId]
})

watch(syncVersion, () => {
  refresh()
})

const toggleAllDates = () => {
  showAllDates.value = !showAllDates.value
}

const toggleSortOrder = () => {
  sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
}

const bulkContextMenuItems = computed<ContextMenuItem[][]>(() => [
  [
    {
      label: t('activity.workspace.menuApplySelected', { count: selectedIds.value.length }),
      icon: 'i-lucide-sparkles',
      disabled: selectedIds.value.length === 0 || isApplying.value,
      onSelect: () => applySelectedToJournal()
    },
    {
      label: t('activity.workspace.menuUnapplySelected'),
      icon: 'i-lucide-undo-2',
      disabled: selectedIds.value.length === 0 || isUnapplying.value,
      onSelect: () => unapplySelectedFromJournal()
    },
    {
      label: t('activity.workspace.menuDeleteSelected'),
      icon: 'i-lucide-trash-2',
      color: 'error',
      disabled: selectedIds.value.length === 0 || isDeleting.value,
      onSelect: () => deleteSelectedItems()
    }
  ],
  [
    {
      label: t('activity.workspace.menuOnlyUnreflected'),
      icon: onlyUnreflected.value ? 'i-lucide-check' : 'i-lucide-filter',
      color: onlyUnreflected.value ? 'primary' : undefined,
      onSelect: () => { onlyUnreflected.value = !onlyUnreflected.value }
    }
  ],
  [
    {
      label: t('activity.workspace.menuSortAsc'),
      icon: sortOrder.value === 'asc' ? 'i-lucide-check' : 'i-lucide-arrow-up-narrow-wide',
      color: sortOrder.value === 'asc' ? 'primary' : undefined,
      onSelect: () => { sortOrder.value = 'asc' }
    },
    {
      label: t('activity.workspace.menuSortDesc'),
      icon: sortOrder.value === 'desc' ? 'i-lucide-check' : 'i-lucide-arrow-down-wide-narrow',
      color: sortOrder.value === 'desc' ? 'primary' : undefined,
      onSelect: () => { sortOrder.value = 'desc' }
    }
  ]
])

const currentList = computed<RefinedTimelineEvent[]>(() => {
  const list = (data.value?.activities || []).slice()
  return list.sort((a, b) => {
    const timeA = new Date(a.timestamp).getTime()
    const timeB = new Date(b.timestamp).getTime()
    return sortOrder.value === 'asc' ? timeA - timeB : timeB - timeA
  })
})

const messageSummary = computed(() => {
  let totalExpense = 0
  let telegramCount = 0
  let whatsappCount = 0
  let cardCount = 0
  let manualCount = 0
  for (const item of currentList.value) {
    if (item.amount) totalExpense += Number(item.amount) || 0
    if (item.source === 'telegram') telegramCount++
    else if (item.source === 'whatsapp') whatsappCount++
    else if (item.source === 'card') cardCount++
    else manualCount++
  }
  return { totalExpense, telegramCount, whatsappCount, cardCount, manualCount }
})

const extractDomain = (url?: string | null): string => {
  if (!url) return t('activity.workspace.domainOther')
  try {
    const parsed = new URL(url)
    return parsed.hostname.replace(/^www\./, '') || t('activity.workspace.domainOther')
  } catch {
    return t('activity.workspace.domainOther')
  }
}

const browseDomains = computed<BrowseDomainSummary[]>(() => {
  if (props.mode !== 'browse') return []
  const counts = new Map<string, number>()
  for (const item of currentList.value) {
    const domain = extractDomain(item.description)
    counts.set(domain, (counts.get(domain) || 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain))
})

const displayedList = computed<RefinedTimelineEvent[]>(() => {
  if (props.mode === 'messages' && selectedMessageSource.value !== 'all') {
    if (selectedMessageSource.value === 'telegram') {
      return currentList.value.filter(item => item.source === 'telegram')
    }
    if (selectedMessageSource.value === 'whatsapp') {
      return currentList.value.filter(item => item.source === 'whatsapp')
    }
    if (selectedMessageSource.value === 'card') {
      return currentList.value.filter(item => item.source === 'card')
    }
    return currentList.value.filter(item => item.source !== 'telegram' && item.source !== 'whatsapp' && item.source !== 'card')
  }
  if (props.mode === 'browse' && selectedBrowseDomain.value !== 'all') {
    return currentList.value.filter(item => extractDomain(item.description) === selectedBrowseDomain.value)
  }
  return currentList.value
})

watch(
  () => browseDomains.value,
  (domains) => {
    if (
      selectedBrowseDomain.value !== 'all'
      && !domains.some(d => d.domain === selectedBrowseDomain.value)
    ) {
      selectedBrowseDomain.value = 'all'
    }
  }
)

watch(
  () => [selectedMessageSource.value, selectedBrowseDomain.value],
  () => {
    const validIds = new Set(displayedList.value.map(item => item.id))
    selectedIds.value = selectedIds.value.filter(id => validIds.has(id))
  }
)

const longStayVisitList = computed(() => {
  return currentList.value.filter((item) => {
    const isVisit = !item.is_activity && !item.is_path
    const duration = item.duration_minutes ?? 0
    return isVisit && duration >= 15 && !item.isIncludedInJournal
  })
})

const selectLongStayVisits = () => {
  selectedIds.value = longStayVisitList.value.map(item => item.id)
}

watch(
  () => currentList.value,
  () => {
    if (props.mode === 'timeline') {
      selectedIds.value = longStayVisitList.value.map(item => item.id)
    }
  },
  { immediate: true }
)

const routeIndexMap = computed(() => {
  const map = new Map<string, RouteNodeBadgeInfo>()

  const placeGroups = new Map<string, RefinedTimelineEvent[]>()
  const activities: RefinedTimelineEvent[] = []

  for (const item of currentList.value) {
    if (item.is_activity) {
      activities.push(item)
      continue
    }
    if (item.is_path) continue
    const lat = typeof item.lat === 'number' ? item.lat : Number(item.lat)
    const lng = typeof item.lng === 'number' ? item.lng : Number(item.lng)
    if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
      const dateKey = item.journal_date || item.timestamp?.split('T')[0] || ''
      if (!placeGroups.has(dateKey)) placeGroups.set(dateKey, [])
      placeGroups.get(dateKey)!.push(item)
    }
  }

  for (const [, list] of placeGroups.entries()) {
    list.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    list.forEach((item, idx) => {
      const isStart = idx === 0
      const isEnd = idx === list.length - 1 && list.length > 1
      const durationMins = item.duration_minutes ?? 0

      const colorInfo = getNodeColorInfo(
        t,
        isStart,
        isEnd,
        durationMins,
        false,
        item.activity_type,
        item.distance_meters,
        currentColor.value,
        item.device_color
      )

      map.set(item.id, {
        index: idx + 1,
        isStart,
        isEnd,
        totalInDay: list.length,
        color: colorInfo.color,
        badgeText: colorInfo.badgeText,
        label: colorInfo.label,
        desc: colorInfo.desc,
        durationMinutes: durationMins,
        isActivity: false,
        shape: colorInfo.shape,
        icon: colorInfo.icon
      })
    })
  }

  // 이동(Activity) 항목은 지도 마커 번호 없이 이동 수단 아이콘·소요시간·거리 배지로만 표시
  for (const item of activities) {
    const durationMins = item.duration_minutes ?? 0
    const colorInfo = getNodeColorInfo(
      t,
      false,
      false,
      durationMins,
      true,
      item.activity_type,
      item.distance_meters,
      currentColor.value,
      item.device_color
    )
    map.set(item.id, {
      index: null,
      isStart: false,
      isEnd: false,
      totalInDay: 0,
      color: colorInfo.color,
      badgeText: colorInfo.badgeText,
      label: colorInfo.label,
      desc: colorInfo.desc,
      durationMinutes: durationMins,
      isActivity: true,
      shape: 'diamond',
      icon: colorInfo.icon
    })
  }
  return map
})

const selectItem = (item: RefinedTimelineEvent) => {
  focusedItemId.value = item.id
}

const handleMapSelect = (itemId: string) => {
  focusedItemId.value = itemId
  nextTick(() => {
    const el = document.getElementById(`activity-card-${itemId}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  })
}

// 이동 노드는 일기 반영·선택 대상이 아님 (목록에 시간·소요시간만 표시)
const selectableList = computed(() => displayedList.value.filter(item => !item.is_activity))

const isAllSelected = computed(() => {
  if (selectableList.value.length === 0) return false
  return selectableList.value.every(item => selectedIds.value.includes(item.id))
})

const toggleSelectAll = () => {
  selectedIds.value = isAllSelected.value ? [] : selectableList.value.map(item => item.id)
}

const applySingleItem = async (item: RefinedTimelineEvent) => {
  applyingItemId.value = item.id
  try {
    await eventApi.apply([item.id])
    notify.success(
      t('activity.workspace.applySuccessTitle'),
      t('activity.workspace.applySuccessDesc', { name: item.custom_title || item.title })
    )
    await refresh()
  } catch (err) {
    notify.fromError(err, t('activity.workspace.applyFailTitle'))
  } finally {
    applyingItemId.value = null
  }
}

const applySelectedToJournal = async () => {
  if (selectedIds.value.length === 0) return
  isApplying.value = true
  try {
    const res = await eventApi.apply(selectedIds.value)
    notify.success(t('activity.workspace.bulkApplySuccessTitle'), res.message)
    selectedIds.value = []
    await refresh()
  } catch (err) {
    notify.fromError(err, t('activity.workspace.applyFailTitle'))
  } finally {
    isApplying.value = false
  }
}

const unapplySingleItem = async (item: RefinedTimelineEvent) => {
  const ok = await confirm({
    title: t('activity.workspace.unapplyConfirmTitle'),
    description: t('activity.workspace.unapplyConfirmMessage', { name: item.custom_title || item.title }),
    confirmLabel: t('activity.workspace.unapplyConfirmLabel')
  })
  if (!ok) return
  unapplyingItemId.value = item.id
  try {
    await eventApi.unapply([item.id])
    notify.success(
      t('activity.workspace.unapplySuccessTitle'),
      t('activity.workspace.unapplySuccessDesc', { name: item.custom_title || item.title })
    )
    await refresh()
  } catch (err) {
    notify.fromError(err, t('activity.workspace.unapplyFailTitle'))
  } finally {
    unapplyingItemId.value = null
  }
}

const unapplySelectedFromJournal = async () => {
  if (selectedIds.value.length === 0) return
  const ok = await confirm({
    title: t('activity.workspace.bulkUnapplyConfirmTitle'),
    description: t('activity.workspace.bulkUnapplyConfirmMessage', { count: selectedIds.value.length }),
    confirmLabel: t('activity.workspace.unapplyConfirmLabel')
  })
  if (!ok) return
  isUnapplying.value = true
  try {
    const res = await eventApi.unapply(selectedIds.value)
    notify.success(t('activity.workspace.bulkUnapplySuccessTitle'), res.message)
    selectedIds.value = []
    await refresh()
  } catch (err) {
    notify.fromError(err, t('activity.workspace.unapplyFailTitle'))
  } finally {
    isUnapplying.value = false
  }
}

const goToJournal = (dateStr: string) => {
  setSharedDate(dateStr)
  router.push(`/?date=${dateStr}`)
}

const handleLocationUpdated = (updatedEvent: RefinedTimelineEvent) => {
  if (!updatedEvent?.id) return

  if (data.value && Array.isArray(data.value.activities)) {
    const target = data.value.activities.find(a => a.id === updatedEvent.id)
    if (target) {
      target.lat = updatedEvent.lat
      target.lng = updatedEvent.lng
      target.title = updatedEvent.title
      target.description = updatedEvent.description
      if (updatedEvent.custom_title !== undefined) target.custom_title = updatedEvent.custom_title
    }
  }

  notify.success(
    t('activity.workspace.locationUpdateSuccessTitle'),
    t('activity.workspace.locationUpdateSuccessDesc', { name: updatedEvent.custom_title || updatedEvent.title })
  )
  refresh()
}

// 수정 모달
const isEditModalOpen = ref(false)
const editingItem = ref<RefinedTimelineEvent | null>(null)

const openEditModal = (item: RefinedTimelineEvent) => {
  editingItem.value = { ...item }
  isEditModalOpen.value = true
}

const onItemUpdated = (updatedEvent?: RefinedTimelineEvent) => {
  if (updatedEvent && data.value && Array.isArray(data.value.activities)) {
    const target = data.value.activities.find(a => a.id === updatedEvent.id)
    if (target) {
      target.custom_title = updatedEvent.custom_title
      target.title = updatedEvent.title
      target.description = updatedEvent.description
      target.category = updatedEvent.category
      target.timestamp = updatedEvent.timestamp
      target.amount = updatedEvent.amount
    }
  }
  const display = updatedEvent?.custom_title || updatedEvent?.title || t('activity.workspace.defaultItemName')
  notify.success(
    t('activity.workspace.editSuccessTitle'),
    t('activity.workspace.editSuccessDesc', { name: display })
  )
  refresh()
}

// 삭제
const deleteSingleItem = async (item: RefinedTimelineEvent) => {
  const name = item.custom_title || item.title
  const ok = await confirm({
    title: t('activity.workspace.deleteConfirmTitle'),
    description: t('activity.workspace.deleteConfirmMessage', { name }),
    confirmLabel: t('activity.workspace.deleteConfirmLabel'),
    destructive: true
  })
  if (!ok) return

  deletingItemId.value = item.id
  try {
    await eventApi.remove(item.id)
    notify.success(
      t('activity.workspace.deleteSuccessTitle'),
      t('activity.workspace.deleteSuccessDesc', { name })
    )
    selectedIds.value = selectedIds.value.filter(id => id !== item.id)
    await refresh()
  } catch (err) {
    notify.fromError(err, t('activity.workspace.deleteFailTitle'))
  } finally {
    deletingItemId.value = null
  }
}

const deleteSelectedItems = async () => {
  if (selectedIds.value.length === 0) return
  // 선택에는 일기 반영용으로 가족 기록이 섞일 수 있음 → 본인 기록만 삭제 (서버는 하나라도 남의 기록이면 전체 거부)
  const byId = new Map(currentList.value.map(item => [item.id, item]))
  const deletableIds = selectedIds.value.filter(id => byId.get(id)?.can_modify !== false)
  const skippedCount = selectedIds.value.length - deletableIds.length
  if (deletableIds.length === 0) {
    notify.warning(t('activity.workspace.deleteFailTitle'), t('activity.readonly.bulkNoneDeletable'))
    return
  }
  const ok = await confirm({
    title: t('activity.workspace.bulkDeleteConfirmTitle'),
    description: [
      t('activity.workspace.bulkDeleteConfirmMessage', { count: deletableIds.length }),
      skippedCount > 0 ? t('activity.readonly.bulkSkipped', { count: skippedCount }) : ''
    ].filter(Boolean).join(' '),
    confirmLabel: t('activity.workspace.bulkDeleteConfirmLabel'),
    destructive: true
  })
  if (!ok) return

  isDeleting.value = true
  try {
    const res = await eventApi.removeMany(deletableIds)
    notify.success(t('activity.workspace.bulkDeleteSuccessTitle'), res.message)
    selectedIds.value = selectedIds.value.filter(id => !deletableIds.includes(id))
    await refresh()
  } catch (err) {
    notify.fromError(err, t('activity.workspace.deleteFailTitle'))
  } finally {
    isDeleting.value = false
  }
}

// 사진 직접 첨부 / 라이트박스
const directPhotoInputRef = ref<HTMLInputElement | null>(null)
const directPhotoTargetItem = ref<RefinedTimelineEvent | null>(null)
const uploadingPhotoItemId = ref<string | null>(null)

const lightboxState = reactive<{
  isOpen: boolean
  photos: EventPhoto[]
  index: number
  placeTitle: string
}>({
  isOpen: false,
  photos: [],
  index: 0,
  placeTitle: ''
})

const triggerDirectPhotoUpload = (item: RefinedTimelineEvent) => {
  directPhotoTargetItem.value = item
  directPhotoInputRef.value?.click()
}

const { uploadPhotos } = usePhotoUpload()

const handleDirectPhotoSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const files = input.files ? Array.from(input.files) : []
  const target = directPhotoTargetItem.value
  if (!files.length || !target) return

  uploadingPhotoItemId.value = target.id
  try {
    const res = await uploadPhotos(files, {
      eventId: target.id,
      date: target.journal_date
    })
    notify.success(t('activity.workspace.photoAttachSuccessTitle'), res.message)
    await refresh()
  } catch (err) {
    notify.fromError(err, t('activity.workspace.photoAttachFailTitle'))
  } finally {
    uploadingPhotoItemId.value = null
    directPhotoTargetItem.value = null
    input.value = ''
  }
}

const openPhotoLightbox = (item: RefinedTimelineEvent, photoIndex: number) => {
  if (!item.photos || item.photos.length === 0) return
  lightboxState.photos = [...item.photos]
  lightboxState.index = photoIndex
  lightboxState.placeTitle = item.custom_title || item.title
  lightboxState.isOpen = true
}

const onPhotoDeleted = async (photoId: string) => {
  lightboxState.photos = lightboxState.photos.filter(p => p.id !== photoId)
  await refresh()
}

const onPhotoCaptionUpdated = async ({ id, caption }: { id: string, caption: string }) => {
  const target = lightboxState.photos.find(p => p.id === id)
  if (target) target.caption = caption
  await refresh()
}

// 메시지·카드내역·메모를 같은 날 방문 장소에 자동 연결 (선택한 날짜, 전체 보기면 모든 날짜)
const linkNodesForCurrentDate = async () => {
  isLinkingNodes.value = true
  try {
    const res = await eventApi.autoLinkNodes(queryDate.value || undefined, queryFrom.value || undefined)
    notify.success(t('activity.nodeLink.autoSuccessTitle'), t('activity.nodeLink.autoSuccessDesc', { count: res.linked }))
    await refresh()
  } catch (err) {
    notify.fromError(err, t('activity.nodeLink.autoFailTitle'))
  } finally {
    isLinkingNodes.value = false
  }
}

provide(ACTIVITY_WORKSPACE_KEY, {
  mode: queryType,
  sharedDate,
  queryFrom,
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
  isLinkingNodes,
  linkNodesForCurrentDate,
  applyingItemId,
  unapplyingItemId,
  deletingItemId,
  uploadingPhotoItemId,
  bulkContextMenuItems,
  toggleAllDates,
  toggleSortOrder,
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
})
</script>

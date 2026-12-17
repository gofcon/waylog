<template>
  <div class="h-full overflow-y-auto">
    <!-- Left 패널: 사진 필터 (상태별 · 날짜별 · 대상 날짜 장소) -->
    <AppPanelTeleport to="left">
      <div class="h-full flex flex-col overflow-hidden p-3 gap-3">
        <div class="shrink-0 pb-2.5 border-b border-default flex items-center justify-between gap-2">
          <GIconText
            as="h2"
            icon="i-lucide-images"
            icon-class="text-gof-600 dark:text-gof-300"
            class="text-sm font-bold text-highlighted"
          >
            {{ $t('activity.photosPage.sidebarTitle') }}
          </GIconText>
          <span class="text-xs font-medium text-muted tabular-nums shrink-0">
            {{ $t('activity.photosPage.countUnit', { count: filteredItems.length }) }}
          </span>
        </div>

        <!-- 요약 정보 -->
        <section class="shrink-0 pb-3 border-b border-default space-y-1.5 text-xs">
          <div class="flex items-center justify-between text-muted">
            <span>{{ $t('activity.photosPage.unlinkedLabel') }}</span>
            <strong class="font-mono text-warning-700 dark:text-warning-300 tabular-nums">
              {{ $t('activity.photosPage.countUnit', { count: unlinkedCount }) }}
            </strong>
          </div>
          <div class="flex items-center justify-between text-muted">
            <span>{{ $t('activity.photosPage.linkedLabel') }}</span>
            <strong class="font-mono text-primary-700 dark:text-primary-400 tabular-nums">
              {{ $t('activity.photosPage.countUnit', { count: linkedCount }) }}
            </strong>
          </div>
          <p v-if="prefix" class="text-[10px] font-mono text-dimmed truncate pt-0.5" :title="prefix">
            {{ prefix }}
          </p>
        </section>

        <!-- 상태 필터 -->
        <section class="shrink-0 space-y-1">
          <h3 class="px-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-dimmed">
            {{ $t('activity.photosPage.statusFilterTitle') }}
          </h3>
          <UButton
            v-for="filter in statusFilters"
            :key="filter.id"
            variant="ghost"
            color="neutral"
            block
            :class="[
              'justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left font-normal',
              filterMode === filter.id
                ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/60 font-bold'
                : 'text-toned hover:bg-elevated'
            ]"
            @click="filterMode = filter.id"
          >
            <GIconText
              :icon="filter.icon"
              :label="filter.label"
              :icon-class="filterMode === filter.id ? 'text-primary-600 dark:text-primary-400' : filter.iconClass"
            />
            <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
              {{ filter.count }}
            </span>
          </UButton>
        </section>

        <!-- 날짜별 필터 -->
        <section class="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div class="shrink-0 flex items-center justify-between px-1.5 pb-1">
            <h3 class="text-[11px] font-bold uppercase tracking-wider text-dimmed">
              {{ $t('activity.photosPage.dateFilterTitle') }}
            </h3>
            <span class="text-[11px] font-mono text-muted tabular-nums">
              {{ dateGroups.length }}
            </span>
          </div>

          <div class="flex-1 min-h-0 overflow-y-auto space-y-0.5 pr-0.5">
            <UButton
              variant="ghost"
              color="neutral"
              block
              :class="[
                'justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left font-normal',
                selectedPhotoDate === 'all'
                  ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/60 font-bold'
                  : 'text-toned hover:bg-elevated'
              ]"
              @click="selectedPhotoDate = 'all'"
            >
              <GIconText
                icon="i-lucide-layers"
                :label="$t('activity.photosPage.allDates')"
                :icon-class="selectedPhotoDate === 'all' ? 'text-primary-600 dark:text-primary-400' : 'text-muted'"
              />
              <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
                {{ items.length }}
              </span>
            </UButton>

            <UButton
              v-for="group in dateGroups"
              :key="group.date"
              variant="ghost"
              color="neutral"
              block
              :class="[
                'justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left font-normal',
                selectedPhotoDate === group.date
                  ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/60 font-bold'
                  : 'text-toned hover:bg-elevated'
              ]"
              @click="selectDateGroup(group.date)"
            >
              <GIconText
                icon="i-lucide-calendar"
                :label="group.date"
                :icon-class="selectedPhotoDate === group.date ? 'text-primary-600 dark:text-primary-400' : 'text-muted'"
                class="font-mono"
              />
              <span class="text-[11px] font-mono tabular-nums shrink-0 opacity-80">
                {{ group.count }}
              </span>
            </UButton>
          </div>
        </section>

        <!-- 하단: 클라우드 연동 설정 바로가기 -->
        <div class="shrink-0 pt-2 border-t border-default">
          <UButton
            to="/settings?tab=integrations"
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-settings"
            block
            class="justify-start"
          >
            {{ $t('activity.photosPage.goToStorageSettings') }}
          </UButton>
        </div>
      </div>
    </AppPanelTeleport>

    <!-- Main 영역: 사진 갤러리 · 선택 일괄 반영 -->
    <UContainer as="section" class="max-w-6xl mx-auto p-3 lg:p-6 space-y-4">
      <GBlockSectionHeader
        :title="$t('activity.photosPage.title')"
        :tooltip="$t('activity.photosPage.description')"
        icon="i-lucide-images"
        icon-class="text-gof-600 dark:text-gof-300"
      >
        <template #actions>
          <UButton
            size="sm"
            color="primary"
            variant="solid"
            icon="i-lucide-upload"
            @click="openPhotoUploadModal()"
          >
            {{ $t('activity.photosPage.uploadButton') }}
          </UButton>
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-refresh-cw"
            :loading="isLoading"
            @click="loadPhotos"
          >
            {{ $t('activity.cloudPhotos.refresh') }}
          </UButton>
        </template>
      </GBlockSectionHeader>

      <!-- 일괄 선택 & 반영 툴바 -->
      <section class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 p-3 rounded-xl bg-muted/50 border border-default text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <UButton
            v-if="selectableVisibleKeys.length > 0"
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-check-square"
            @click="toggleSelectAllVisible"
          >
            {{ allVisibleSelected ? $t('activity.cloudPhotos.deselectAll') : $t('activity.cloudPhotos.selectAllUnlinked') }}
          </UButton>

          <UBadge
            v-if="selectedKeys.size > 0"
            color="primary"
            variant="solid"
            size="xs"
          >
            {{ $t('activity.cloudPhotos.selectedCount', { count: selectedKeys.size }) }}
          </UBadge>

          <UButton
            size="xs"
            color="primary"
            icon="i-lucide-sparkles"
            :disabled="selectedKeys.size === 0"
            :loading="isAttaching"
            @click="attachKeys(Array.from(selectedKeys))"
          >
            {{ $t('activity.cloudPhotos.autoAttachSelected') }}
          </UButton>
        </div>

        <!-- 지정 날짜 방문 장소에 수동 반영 -->
        <div class="flex flex-wrap items-center gap-1.5">
          <UInput
            :model-value="sharedDate"
            type="date"
            size="xs"
            class="w-36 font-mono"
            :aria-label="$t('activity.photosPage.targetDateAria')"
            @update:model-value="(val) => { if (val) setDate(String(val)) }"
          />
          <USelect
            v-model="targetEventId"
            :items="selectablePlaceItems"
            :placeholder="selectablePlaceItems.length > 0 ? $t('activity.cloudPhotos.pickPlacePlaceholder') : $t('activity.photosPage.noPlacesOnDate')"
            :disabled="selectablePlaceItems.length === 0"
            size="xs"
            class="w-48 lg:w-56"
          />
          <UButton
            size="xs"
            color="neutral"
            variant="solid"
            icon="i-lucide-pin"
            :disabled="selectedKeys.size === 0 || !targetEventId"
            :loading="isAttaching"
            @click="attachKeys(Array.from(selectedKeys), targetEventId)"
          >
            {{ $t('activity.cloudPhotos.attachToPlace') }}
          </UButton>
        </div>
      </section>

      <!-- 결과 메시지 -->
      <UAlert
        v-if="actionResultMsg"
        :color="actionResultTone"
        variant="subtle"
        :icon="actionResultTone === 'primary' ? 'i-lucide-check-circle' : 'i-lucide-info'"
        :description="actionResultMsg"
      />

      <!-- R2 미설정 안내 -->
      <UAlert
        v-if="!isLoading && !s3Configured && !loadError"
        color="neutral"
        variant="subtle"
        icon="i-lucide-cloud-off"
        :title="$t('settings.integrations.photos.s3NotConfiguredTitle')"
        :description="$t('settings.integrations.photos.s3NotConfiguredDesc')"
      >
        <template #actions>
          <UButton
            to="/settings?tab=integrations"
            size="xs"
            color="primary"
            variant="soft"
            icon="i-lucide-settings"
          >
            {{ $t('activity.photosPage.goToStorageSettings') }}
          </UButton>
        </template>
      </UAlert>

      <!-- 로딩 / 오류 / 빈 상태 -->
      <GLoading
        v-else-if="isLoading && items.length === 0"
        variant="block"
        size="sm"
        class="py-16"
        :label="$t('activity.cloudPhotos.loading')"
      />

      <UAlert
        v-else-if="loadError"
        color="error"
        variant="subtle"
        icon="i-lucide-alert-circle"
        :description="loadError"
      />

      <UAlert
        v-else-if="filteredItems.length === 0"
        color="neutral"
        variant="subtle"
        icon="i-lucide-images"
        :description="items.length === 0 ? $t('activity.cloudPhotos.emptyBucket', { prefix: prefix || 'photos/u/' }) : $t('activity.cloudPhotos.emptyFilter')"
      />

      <!-- 사진 그리드 -->
      <div v-else class="space-y-4">
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <article
            v-for="item in visibleItems"
            :key="item.key"
            :class="[
              'group rounded-xl border overflow-hidden bg-default transition-colors flex flex-col',
              selectedKeys.has(item.key)
                ? 'border-primary-500 ring-1 ring-primary-500/40'
                : 'border-default hover:border-accented'
            ]"
          >
            <div class="relative w-full aspect-square shrink-0 bg-muted overflow-hidden">
              <div
                v-if="failedImageKeys.has(item.key)"
                class="absolute inset-0 flex flex-col items-center justify-center gap-1 p-3 text-center text-muted"
              >
                <UIcon name="i-lucide-image-off" class="size-6 opacity-60" />
                <span class="text-[10px]">{{ $t('activity.cloudPhotos.imageLoadFailed') }}</span>
              </div>
              <NuxtImg
                v-else
                provider="none"
                :src="item.previewUrl"
                :alt="item.fileName"
                loading="lazy"
                decoding="async"
                class="absolute inset-0 w-full h-full object-cover cursor-pointer transition-transform group-hover:scale-[1.02]"
                @click="previewItem = item"
                @error="markImageFailed(item.key)"
              />

              <div
                v-if="!item.linked"
                class="absolute top-2 left-2 z-10 bg-default/90 backdrop-blur-xs rounded-md p-0.5 shadow-xs"
              >
                <UCheckbox
                  :model-value="selectedKeys.has(item.key)"
                  size="sm"
                  :aria-label="$t('activity.cloudPhotos.selectPhotoAria', { name: item.fileName })"
                  @update:model-value="() => toggleKey(item.key)"
                />
              </div>

              <div class="absolute top-2 right-2 z-10">
                <UBadge
                  :color="item.linked ? 'success' : 'warning'"
                  variant="solid"
                  size="xs"
                >
                  {{ item.linked ? $t('activity.photosPage.reflectedBadge') : $t('activity.photosPage.unreflectedBadge') }}
                </UBadge>
              </div>
            </div>

            <div class="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between min-w-0">
              <div class="space-y-0.5 min-w-0">
                <p class="font-medium text-xs text-highlighted truncate" :title="item.relPath">
                  {{ item.fileName }}
                </p>
                <div class="flex items-center justify-between gap-1 text-[11px] text-muted">
                  <span v-if="item.lastModified" class="truncate">
                    <GTime :value="item.lastModified" format="date" />
                  </span>
                  <span v-else>-</span>
                  <span class="font-mono shrink-0">{{ formatBytes(item.size) }}</span>
                </div>
              </div>

              <!-- 하단 상태 / 단건 반영 버튼 -->
              <div class="pt-1 border-t border-default/60 flex items-center justify-between gap-1.5">
                <template v-if="item.linked">
                  <span
                    class="text-[11px] font-medium text-primary-700 dark:text-primary-400 truncate"
                    :title="`${item.linkedJournalDate || ''} · ${item.linkedEventTitle || ''}`"
                  >
                    {{ item.linkedEventTitle || item.linkedJournalDate }}
                  </span>
                  <UButton
                    v-if="item.linkedJournalDate"
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-book-open"
                    class="shrink-0"
                    @click="goToJournal(item.linkedJournalDate)"
                  >
                    {{ $t('activity.timelineList.journal') }}
                  </UButton>
                </template>
                <template v-else>
                  <span class="text-[11px] text-muted truncate">
                    {{ $t('activity.photosPage.readyToReflect') }}
                  </span>
                  <UButton
                    size="xs"
                    color="primary"
                    variant="soft"
                    icon="i-lucide-sparkles"
                    class="shrink-0"
                    :loading="attachingSingleKey === item.key"
                    @click="attachSingle(item.key)"
                  >
                    {{ $t('activity.photosPage.reflectSingleButton') }}
                  </UButton>
                </template>
              </div>
            </div>
          </article>
        </div>

        <div v-if="filteredItems.length > visibleLimit" class="flex justify-center pt-1">
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-chevron-down"
            @click="visibleLimit += 16"
          >
            {{ $t('activity.cloudPhotos.loadMore', { remaining: filteredItems.length - visibleLimit }) }}
          </UButton>
        </div>
      </div>
    </UContainer>

    <!-- 확대 미리보기 모달 -->
    <Teleport to="body">
      <div
        v-if="previewItem"
        class="fixed inset-0 z-[80] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="previewItem = null"
      >
        <div class="max-w-3xl w-full bg-default border border-default rounded-2xl overflow-hidden shadow-2xl">
          <div class="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-default">
            <div class="min-w-0">
              <p class="font-bold text-xs text-highlighted truncate">
                {{ previewItem.fileName }}
              </p>
              <p class="text-[10px] text-muted font-mono truncate">
                {{ previewItem.relPath }} · {{ formatBytes(previewItem.size) }}
              </p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <UButton
                v-if="!previewItem.linked"
                size="xs"
                :color="selectedKeys.has(previewItem.key) ? 'neutral' : 'primary'"
                :variant="selectedKeys.has(previewItem.key) ? 'outline' : 'solid'"
                :icon="selectedKeys.has(previewItem.key) ? 'i-lucide-check' : 'i-lucide-plus'"
                @click="toggleKey(previewItem.key)"
              >
                {{ selectedKeys.has(previewItem.key) ? $t('activity.cloudPhotos.selectedLabel') : $t('activity.cloudPhotos.selectForAttach') }}
              </UButton>
              <UButton
                size="xs"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                square
                :aria-label="$t('activity.photoModal.close')"
                @click="previewItem = null"
              />
            </div>
          </div>
          <div class="bg-black flex items-center justify-center max-h-[75vh] overflow-hidden">
            <NuxtImg
              provider="none"
              :src="previewItem.previewUrl"
              :alt="previewItem.fileName"
              class="max-h-[75vh] w-auto object-contain"
            />
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type {
  ActivitiesApiResponse,
  RefinedTimelineEvent,
  S3CloudPhotoItem,
  S3CloudPhotoListResponse
} from '#shared/types/domain'

definePageMeta({
  auth: true,
  panels: {
    left: { open: true, teleport: true, size: 280, minSize: 220, maxSize: 380 },
    right: false
  }
})

const router = useRouter()
const { t } = useI18n()
const notify = useNotify()
const { selectedDate: sharedDate, setDate } = useSelectedDate()
const { openPhotoUploadModal, syncVersion, notifySyncCompleted } = useActivitySync()

const isLoading = ref(false)
const isAttaching = ref(false)
const attachingSingleKey = ref<string | null>(null)
const loadError = ref('')
const actionResultMsg = ref('')
const actionResultTone = ref<'primary' | 'warning'>('primary')
const s3Configured = ref(true)
const prefix = ref('')
const items = ref<S3CloudPhotoItem[]>([])
const filterMode = ref<'unlinked' | 'all' | 'linked'>('unlinked')
const selectedPhotoDate = ref<string>('all')
const selectedKeys = ref<Set<string>>(new Set())
const failedImageKeys = ref<Set<string>>(new Set())
const visibleLimit = ref(16)
const targetEventId = ref<string | undefined>(undefined)
const previewItem = ref<S3CloudPhotoItem | null>(null)

const markImageFailed = (key: string) => {
  const next = new Set(failedImageKeys.value)
  next.add(key)
  failedImageKeys.value = next
}

// 현재 선택 날짜(sharedDate)의 방문 장소 목록 (지정 장소 수동 반영용)
const activityQuery = computed(() => ({
  type: 'timeline',
  date: sharedDate.value,
  today: dayjs().format('YYYY-MM-DD')
}))

const { data: timelineData } = useLazyFetch<ActivitiesApiResponse>('/api/activities', {
  key: 'waylog-photos-page-places',
  query: activityQuery
})

const selectablePlaceItems = computed(() =>
  ((timelineData.value?.activities || []) as RefinedTimelineEvent[])
    .filter(ev => Boolean(ev.id) && !ev.is_activity)
    .map((ev) => {
      const timeStr = ev.timestamp?.includes('T') ? ev.timestamp.split('T')[1]?.slice(0, 5) : ev.timestamp || ''
      return {
        label: `[${timeStr}] ${ev.custom_title || ev.title}`,
        value: ev.id
      }
    })
)

watch(selectablePlaceItems, (list) => {
  if (targetEventId.value && !list.some(item => item.value === targetEventId.value)) {
    targetEventId.value = undefined
  }
})

const getItemDateStr = (item: S3CloudPhotoItem): string => {
  if (item.linkedJournalDate) return item.linkedJournalDate
  if (item.takenAt && /^\d{4}-\d{2}-\d{2}/.test(item.takenAt)) return item.takenAt.slice(0, 10)
  if (item.lastModified) {
    const parsed = dayjs(item.lastModified)
    if (parsed.isValid()) return parsed.format('YYYY-MM-DD')
  }
  return ''
}

const linkedCount = computed(() => items.value.filter(i => i.linked).length)
const unlinkedCount = computed(() => items.value.filter(i => !i.linked).length)

const statusFilters = computed(() => [
  {
    id: 'unlinked' as const,
    label: t('activity.photosPage.unreflectedBadge'),
    icon: 'i-lucide-clock',
    iconClass: 'text-warning-500',
    count: unlinkedCount.value
  },
  {
    id: 'all' as const,
    label: t('activity.photosPage.allPhotos'),
    icon: 'i-lucide-images',
    iconClass: 'text-muted',
    count: items.value.length
  },
  {
    id: 'linked' as const,
    label: t('activity.photosPage.reflectedBadge'),
    icon: 'i-lucide-check-circle-2',
    iconClass: 'text-primary-500',
    count: linkedCount.value
  }
])

const dateGroups = computed(() => {
  const map = new Map<string, number>()
  for (const item of items.value) {
    const d = getItemDateStr(item)
    if (!d) continue
    map.set(d, (map.get(d) || 0) + 1)
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, count]) => ({ date, count }))
})

const filteredItems = computed(() => {
  return items.value.filter((item) => {
    if (filterMode.value === 'unlinked' && item.linked) return false
    if (filterMode.value === 'linked' && !item.linked) return false
    if (selectedPhotoDate.value !== 'all' && getItemDateStr(item) !== selectedPhotoDate.value) return false
    return true
  })
})

const visibleItems = computed(() => filteredItems.value.slice(0, visibleLimit.value))

watch([filterMode, selectedPhotoDate], () => {
  visibleLimit.value = 16
})

const selectableVisibleKeys = computed(() =>
  filteredItems.value.filter(i => !i.linked).map(i => i.key)
)

const allVisibleSelected = computed(() =>
  selectableVisibleKeys.value.length > 0
  && selectableVisibleKeys.value.every(k => selectedKeys.value.has(k))
)

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const selectDateGroup = (date: string) => {
  selectedPhotoDate.value = date
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    setDate(date)
  }
}

const toggleKey = (key: string) => {
  const next = new Set(selectedKeys.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  selectedKeys.value = next
}

const toggleSelectAllVisible = () => {
  const next = new Set(selectedKeys.value)
  if (allVisibleSelected.value) {
    for (const k of selectableVisibleKeys.value) next.delete(k)
  } else {
    for (const k of selectableVisibleKeys.value) next.add(k)
  }
  selectedKeys.value = next
}

const goToJournal = (dateStr: string) => {
  setDate(dateStr)
  router.push('/')
}

const loadPhotos = async () => {
  isLoading.value = true
  loadError.value = ''
  try {
    const res = await $fetch<S3CloudPhotoListResponse>('/api/photos/s3-list', {
      query: { limit: 1000 }
    })
    s3Configured.value = res.s3Configured
    prefix.value = res.prefix || ''
    items.value = res.items || []
    failedImageKeys.value = new Set()

    const unlinkedKeySet = new Set(items.value.filter(i => !i.linked).map(i => i.key))
    const pruned = new Set<string>()
    for (const k of selectedKeys.value) {
      if (unlinkedKeySet.has(k)) pruned.add(k)
    }
    selectedKeys.value = pruned

    if (filterMode.value === 'unlinked' && unlinkedKeySet.size === 0 && items.value.length > 0) {
      filterMode.value = 'all'
    }
  } catch (err: unknown) {
    loadError.value = toErrorMessage(err, t('activity.cloudPhotos.loadFailed'))
  } finally {
    isLoading.value = false
  }
}

const attachKeys = async (keys: string[], explicitEventId?: string) => {
  if (keys.length === 0) return
  isAttaching.value = true
  actionResultMsg.value = ''
  try {
    const res = await $fetch<{
      success: boolean
      newlyLinkedCount: number
      message: string
    }>('/api/photos/scan-s3', {
      method: 'POST',
      body: {
        keys,
        eventId: explicitEventId || undefined
      }
    })
    actionResultMsg.value = res.message
    if (res.newlyLinkedCount > 0) {
      actionResultTone.value = 'primary'
      notify.success(t('activity.cloudPhotos.attachCompleteTitle'), res.message)
    } else {
      actionResultTone.value = 'warning'
      notify.warning(t('activity.cloudPhotos.attachCompleteTitle'), res.message)
    }
    await loadPhotos()
    if (res.newlyLinkedCount > 0) {
      notifySyncCompleted()
    }
  } catch (err: unknown) {
    notify.fromError(err, t('activity.cloudPhotos.attachFailedTitle'))
  } finally {
    isAttaching.value = false
  }
}

const attachSingle = async (key: string) => {
  attachingSingleKey.value = key
  try {
    await attachKeys([key], targetEventId.value)
  } finally {
    attachingSingleKey.value = null
  }
}

watch(syncVersion, () => {
  loadPhotos()
})

onMounted(() => {
  loadPhotos()
})
</script>

<template>
  <div class="h-full overflow-y-auto">
    <!-- Left 패널: 사진 필터 (상태별 · 날짜별 · 대상 날짜 장소) -->
    <AppPanelTeleport to="left">
      <ActivitySidebar
        icon="i-lucide-images"
        :title="$t('activity.photosPage.sidebarTitle')"
        :count="filteredItems.length"
        :count-text="$t('activity.photosPage.countUnit', { count: filteredItems.length })"
        :hint="$t('activity.photosPage.description')"
      >
        <!-- 상태 필터 -->
        <ActivityFilterList
          v-model="filterMode"
          :title="$t('activity.photosPage.statusFilterTitle')"
          :items="statusFilters"
        />

        <!-- 날짜별 필터 -->
        <ActivityFilterList
          :model-value="dateFilterValue"
          scrollable
          :title="$t('activity.photosPage.dateFilterTitle')"
          :meta="String(dateGroups.length)"
          :items="dateFilters"
          @update:model-value="onDateFilterSelect"
        />

        <!-- 하단: 클라우드 연동 설정 바로가기 -->
        <div class="shrink-0 pt-2 border-t border-default">
          <UButton
            to="/settings?tab=storage"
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
      </ActivitySidebar>
    </AppPanelTeleport>

    <!-- Main 영역: 사진 갤러리 (제목은 왼쪽 패널 헤더, 본문은 일괄 작업 바부터) -->
    <UContainer as="section" class="max-w-5xl mx-auto p-3 lg:p-6 space-y-3">
      <!-- 일괄 작업 바: 다른 활동 화면의 ActivityBulkActionBar 와 같은 배치 -->
      <div class="pb-3 border-b border-default flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2 min-w-0">
          <UCheckbox
            v-if="selectableVisibleKeys.length > 0"
            :model-value="allVisibleSelected"
            :label="$t('activity.cloudPhotos.selectAllUnlinked')"
            :ui="{ label: 'text-xs font-semibold text-toned cursor-pointer' }"
            @update:model-value="toggleSelectAllVisible"
          />

          <UBadge
            v-if="selectedKeys.size > 0"
            color="primary"
            variant="subtle"
            size="sm"
          >
            {{ $t('activity.cloudPhotos.selectedCount', { count: selectedKeys.size }) }}
          </UBadge>

          <!-- 헤더 날짜의 방문 장소에 직접 연결 -->
          <USelect
            v-model="targetEventId"
            :items="selectablePlaceItems"
            :placeholder="selectablePlaceItems.length > 0 ? $t('activity.cloudPhotos.pickPlacePlaceholder') : $t('activity.photosPage.noPlacesOnDate')"
            :disabled="selectablePlaceItems.length === 0"
            size="sm"
            class="w-48 lg:w-56"
          />
          <UButton
            size="sm"
            color="primary"
            icon="i-lucide-map-pin"
            :disabled="selectedKeys.size === 0 || !targetEventId"
            :loading="isAttaching"
            @click="targetEventId && attachKeys(Array.from(selectedKeys), targetEventId)"
          >
            {{ $t('activity.cloudPhotos.attachToPlace') }}
          </UButton>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <UButton
            v-if="canUploadPhotos"
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-upload"
            @click="openPhotoUploadModal()"
          >
            {{ $t('activity.photosPage.uploadButton') }}
          </UButton>
          <UTooltip :text="$t('activity.cloudPhotos.refresh')">
            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              icon="i-lucide-refresh-cw"
              square
              :loading="isLoading"
              :aria-label="$t('activity.cloudPhotos.refresh')"
              @click="loadPhotos"
            />
          </UTooltip>
        </div>
      </div>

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
            to="/settings?tab=storage"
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

      <UEmpty
        v-else-if="filteredItems.length === 0"
        variant="naked"
        icon="i-lucide-images"
        :description="emptyMessage"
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
                ? 'border-primary ring-1 ring-primary/40'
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
                @click="openPreview(item.key)"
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

              <!-- 목록 화면과 같은 subtle 배지, 사진 위에서도 읽히도록 바탕만 깔아줌 -->
              <div class="absolute top-2 right-2 z-10 rounded-md bg-default shadow-xs">
                <GBadge
                  :value="item.linked ? 'linked' : 'unlinked'"
                  :map="placeLinkBadges"
                  size="xs"
                />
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

              <!-- 하단 연결 장소 / 단건 장소 연결 버튼 -->
              <div class="pt-1 border-t border-default/60 flex items-center justify-between gap-1.5">
                <template v-if="item.linked">
                  <span
                    class="text-[11px] font-medium text-primary-strong truncate"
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
                <UDropdownMenu
                  v-else
                  :items="placeMenuFor(item.key)"
                  :content="{ align: 'end' }"
                >
                  <UButton
                    size="xs"
                    color="primary"
                    variant="soft"
                    icon="i-lucide-map-pin"
                    class="shrink-0 ml-auto"
                    :disabled="selectablePlaceItems.length === 0"
                    :loading="attachingSingleKey === item.key"
                  >
                    {{ $t('activity.photosPage.linkSingleButton') }}
                  </UButton>
                </UDropdownMenu>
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

    <!-- 확대 미리보기: 다른 활동 화면과 같은 사진 뷰어 (보기 전용) -->
    <PhotoLightboxModal
      readonly
      :is-open="previewIndex !== null"
      :photos="previewPhotos"
      :initial-index="previewIndex ?? 0"
      @close="previewIndex = null"
    >
      <template #actions="{ index }">
        <UButton
          v-if="filteredItems[index] && !filteredItems[index].linked"
          size="xs"
          :color="selectedKeys.has(filteredItems[index].key) ? 'neutral' : 'primary'"
          :variant="selectedKeys.has(filteredItems[index].key) ? 'outline' : 'solid'"
          :icon="selectedKeys.has(filteredItems[index].key) ? 'i-lucide-check' : 'i-lucide-plus'"
          @click="toggleKey(filteredItems[index].key)"
        >
          {{ selectedKeys.has(filteredItems[index].key) ? $t('activity.cloudPhotos.selectedLabel') : $t('activity.cloudPhotos.selectForAttach') }}
        </UButton>
      </template>
    </PhotoLightboxModal>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type {
  ActivitiesApiResponse,
  EventPhoto,
  RefinedTimelineEvent,
  S3CloudPhotoItem,
  S3CloudPhotoListResponse
} from '#shared/types/domain'
import type { ActivityFilterItem } from '~/utils/activityTypes'

definePageMeta({
  auth: true,
  panels: {
    left: { open: true, teleport: true, size: 280, minSize: 220, maxSize: 380 },
    right: false
  }
})

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const notify = useNotify()
const { selectedDate: sharedDate, setDate, rangeFrom, isRange } = useSelectedDate()
const { openPhotoUploadModal, syncVersion, notifySyncCompleted } = useActivitySync()
// 저장소에 쓸 수 없으면(미등록 · 읽기 전용 키) 올리기 버튼을 숨김
const { canUpload: canUploadPhotos } = useUserStorage()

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
// 다른 활동 화면과 같이 헤더 날짜(구간)를 따름. ?date=all 이면 전체 기간
const showAllDates = ref(route.query.date === 'all')
const selectedKeys = ref<Set<string>>(new Set())
const failedImageKeys = ref<Set<string>>(new Set())
const visibleLimit = ref(16)
const targetEventId = ref<string | undefined>(undefined)
const previewIndex = ref<number | null>(null)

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
        // 전체 기간을 보는 중에도 어느 날의 장소인지 알 수 있게 날짜를 함께 표시
        label: `${ev.journal_date.slice(5)} ${timeStr} ${ev.custom_title || ev.title}`,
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

watch([sharedDate, rangeFrom], () => {
  showAllDates.value = false
})

// 헤더 날짜(구간) 안의 사진
const dateScopedItems = computed(() => {
  if (showAllDates.value) return items.value
  const from = rangeFrom.value
  const to = sharedDate.value
  return items.value.filter((item) => {
    const d = getItemDateStr(item)
    return Boolean(d) && d >= from && d <= to
  })
})

const linkedCount = computed(() => dateScopedItems.value.filter(i => i.linked).length)
const unlinkedCount = computed(() => dateScopedItems.value.filter(i => !i.linked).length)

type PhotoStatusFilter = 'unlinked' | 'all' | 'linked'

const statusFilters = computed<Array<ActivityFilterItem & { id: PhotoStatusFilter }>>(() => [
  {
    id: 'unlinked',
    label: t('activity.status.placeUnlinked'),
    icon: 'i-lucide-circle-dashed',
    count: unlinkedCount.value
  },
  {
    id: 'all',
    label: t('activity.photosPage.allPhotos'),
    icon: 'i-lucide-images',
    iconClass: 'text-muted',
    count: dateScopedItems.value.length
  },
  {
    id: 'linked',
    label: t('activity.status.placeLinked'),
    icon: 'i-lucide-map-pin-check',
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

const dateFilters = computed<ActivityFilterItem[]>(() => [
  {
    id: 'all',
    label: t('activity.photosPage.allDates'),
    icon: 'i-lucide-layers',
    count: items.value.length
  },
  ...dateGroups.value.map(group => ({
    id: group.date,
    label: group.date,
    icon: 'i-lucide-calendar',
    count: group.count,
    mono: true
  }))
])

// 날짜 목록: 선택 = 전체 기간 또는 헤더의 단일 날짜 (구간이면 선택 표시 없음)
const dateFilterValue = computed(() => {
  if (showAllDates.value) return 'all'
  return isRange.value ? '' : sharedDate.value
})

const onDateFilterSelect = (id: string) => {
  if (id === 'all') {
    showAllDates.value = true
    return
  }
  setDate(id)
  showAllDates.value = false
}

const filteredItems = computed(() => {
  return dateScopedItems.value.filter((item) => {
    if (filterMode.value === 'unlinked' && item.linked) return false
    if (filterMode.value === 'linked' && !item.linked) return false
    return true
  })
})

const emptyMessage = computed(() => {
  if (items.value.length === 0) return t('activity.cloudPhotos.emptyBucket', { prefix: prefix.value || 'photos/u/' })
  if (dateScopedItems.value.length === 0) return t('activity.cloudPhotos.emptyDate')
  return t('activity.cloudPhotos.emptyFilter')
})

// 미리보기 뷰어용 (현재 필터 결과 안에서 좌우 이동)
const previewPhotos = computed<EventPhoto[]>(() =>
  filteredItems.value.map(item => ({
    id: item.linkedPhotoId || item.key,
    event_id: item.linkedEventId || '',
    journal_date: getItemDateStr(item),
    url: item.previewUrl,
    original_name: item.fileName,
    mime_type: '',
    file_size: item.size,
    taken_at: item.takenAt
  }))
)

const openPreview = (key: string) => {
  const idx = filteredItems.value.findIndex(i => i.key === key)
  if (idx >= 0) previewIndex.value = idx
}

const visibleItems = computed(() => filteredItems.value.slice(0, visibleLimit.value))

watch([filterMode, dateScopedItems], () => {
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
  router.push(`/diary?date=${dateStr}`)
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

    if (filterMode.value === 'unlinked' && unlinkedCount.value === 0 && dateScopedItems.value.length > 0) {
      filterMode.value = 'all'
    }
  } catch (err: unknown) {
    loadError.value = toErrorMessage(err, t('activity.cloudPhotos.loadFailed'))
  } finally {
    isLoading.value = false
  }
}

const attachKeys = async (keys: string[], eventId: string) => {
  if (keys.length === 0) return
  isAttaching.value = true
  actionResultMsg.value = ''
  try {
    const res = await $fetch<{
      success: boolean
      newlyLinkedCount: number
      message: string
    }>('/api/photos/attach', {
      method: 'POST',
      body: { keys, eventId }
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

const attachSingle = async (key: string, eventId: string) => {
  attachingSingleKey.value = key
  try {
    await attachKeys([key], eventId)
  } finally {
    attachingSingleKey.value = null
  }
}

const placeMenuFor = (key: string) => selectablePlaceItems.value.map(place => ({
  label: place.label,
  onSelect: () => {
    void attachSingle(key, place.value)
  }
}))

watch(syncVersion, () => {
  loadPhotos()
})

onMounted(() => {
  loadPhotos()
})
</script>

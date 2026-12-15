<template>
  <section class="space-y-3 text-xs">
    <!-- 필터 & 새로고침 바 -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-1.5">
        <UButton
          v-for="tab in filterButtons"
          :key="tab.id"
          size="xs"
          :color="filterMode === tab.id ? 'primary' : 'neutral'"
          :variant="filterMode === tab.id ? 'solid' : 'outline'"
          @click="filterMode = tab.id"
        >
          {{ tab.label }}
        </UButton>
      </div>

      <div class="flex items-center gap-1.5">
        <UButton
          v-if="selectableVisibleKeys.length > 0"
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-check-square"
          @click="toggleSelectAllVisible"
        >
          {{ allVisibleSelected ? $t('activity.cloudPhotos.deselectAll') : $t('activity.cloudPhotos.selectAllUnlinked') }}
        </UButton>
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-refresh-cw"
          :loading="isLoading"
          @click="loadPhotos"
        >
          {{ $t('activity.cloudPhotos.refresh') }}
        </UButton>
      </div>
    </div>

    <!-- 선택 일괄 첨부 액션 바 -->
    <div
      v-if="selectedKeys.size > 0"
      class="flex flex-col lg:flex-row lg:items-center justify-between gap-2 p-2.5 rounded-xl bg-primary-50/70 dark:bg-primary-950/30 border border-primary-200/70 dark:border-primary-900"
    >
      <div class="flex items-center gap-2 flex-wrap">
        <UBadge color="primary" variant="solid" size="xs">
          {{ $t('activity.cloudPhotos.selectedCount', { count: selectedKeys.size }) }}
        </UBadge>
        <UButton
          size="xs"
          color="primary"
          icon="i-lucide-sparkles"
          :loading="isAttaching"
          @click="attachSelected()"
        >
          {{ $t('activity.cloudPhotos.autoAttachSelected') }}
        </UButton>
      </div>

      <!-- 타임라인 장소 목록이 전달된 경우 지정 장소 바로 첨부 지원 -->
      <div v-if="selectablePlaceItems.length > 0" class="flex items-center gap-1.5 min-w-0">
        <USelect
          v-model="targetEventId"
          :items="selectablePlaceItems"
          :placeholder="$t('activity.cloudPhotos.pickPlacePlaceholder')"
          size="xs"
          :ui="{ content: 'z-[70]' }"
          class="w-48 lg:w-56"
        />
        <UButton
          size="xs"
          color="neutral"
          variant="solid"
          icon="i-lucide-pin"
          :disabled="!targetEventId"
          :loading="isAttaching"
          @click="attachSelected(targetEventId)"
        >
          {{ $t('activity.cloudPhotos.attachToPlace') }}
        </UButton>
      </div>
    </div>

    <!-- 결과 안내 -->
    <UAlert
      v-if="actionResultMsg"
      :color="actionResultTone"
      variant="subtle"
      :icon="actionResultTone === 'primary' ? 'i-lucide-check-circle' : 'i-lucide-info'"
      :description="actionResultMsg"
    />

    <!-- 로딩 / 빈 상태 / 썸네일 그리드 -->
    <GLoading
      v-if="isLoading && items.length === 0"
      variant="block"
      size="sm"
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

    <div
      v-else
      class="space-y-2.5"
    >
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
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
              class="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center text-muted"
            >
              <UIcon name="i-lucide-image-off" class="size-5 opacity-60" />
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

            <!-- 좌상단 선택 체크박스 (미연결 사진만) -->
            <div
              v-if="!item.linked"
              class="absolute top-1.5 left-1.5 z-10 bg-default/90 backdrop-blur-xs rounded-md p-0.5 shadow-xs"
            >
              <UCheckbox
                :model-value="selectedKeys.has(item.key)"
                size="sm"
                :aria-label="$t('activity.cloudPhotos.selectPhotoAria', { name: item.fileName })"
                @update:model-value="() => toggleKey(item.key)"
              />
            </div>

            <!-- 우상단 연결 상태 배지 -->
            <div class="absolute top-1.5 right-1.5 z-10">
              <UBadge
                :color="item.linked ? 'success' : 'warning'"
                variant="solid"
                size="xs"
              >
                {{ item.linked ? $t('activity.cloudPhotos.linkedBadge') : $t('activity.cloudPhotos.unlinkedBadge') }}
              </UBadge>
            </div>
          </div>

          <div class="p-2 space-y-0.5 min-w-0">
            <p class="font-medium text-[11px] text-highlighted truncate" :title="item.relPath">
              {{ item.fileName }}
            </p>
            <p
              v-if="item.linked && item.linkedEventTitle"
              class="text-[10px] text-primary-700 dark:text-primary-400 truncate"
              :title="`${item.linkedJournalDate || ''} · ${item.linkedEventTitle}`"
            >
              {{ item.linkedEventTitle }}
            </p>
            <div class="flex items-center justify-between gap-1 text-[10px] text-muted">
              <span v-if="item.lastModified" class="truncate">
                <GTime :value="item.lastModified" format="date" />
              </span>
              <span v-else>-</span>
              <span class="font-mono shrink-0">{{ formatBytes(item.size) }}</span>
            </div>
          </div>
        </article>
      </div>

      <div v-if="filteredItems.length > visibleLimit" class="flex justify-center">
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-chevron-down"
          @click="visibleLimit += 16"
        >
          {{ $t('activity.cloudPhotos.loadMore', { remaining: filteredItems.length - visibleLimit }) }}
        </UButton>
      </div>
    </div>

    <!-- 이미지 확대 미리보기 모달 -->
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
  </section>
</template>

<script setup lang="ts">
import type {
  RefinedTimelineEvent,
  S3CloudPhotoItem,
  S3CloudPhotoListResponse
} from '#shared/types/domain'

const props = withDefaults(defineProps<{
  events?: RefinedTimelineEvent[]
  currentDate?: string
}>(), {
  events: () => [],
  currentDate: ''
})

const emit = defineEmits<{
  attached: []
}>()

const { t } = useI18n()
const notify = useNotify()

const isLoading = ref(false)
const isAttaching = ref(false)
const loadError = ref('')
const actionResultMsg = ref('')
const actionResultTone = ref<'primary' | 'warning'>('primary')
const prefix = ref('')
const items = ref<S3CloudPhotoItem[]>([])
const filterMode = ref<'unlinked' | 'all' | 'linked'>('unlinked')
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

const linkedCount = computed(() => items.value.filter(i => i.linked).length)
const unlinkedCount = computed(() => items.value.filter(i => !i.linked).length)

const filterButtons = computed(() => [
  { id: 'unlinked' as const, label: t('activity.cloudPhotos.filterUnlinked', { count: unlinkedCount.value }) },
  { id: 'all' as const, label: t('activity.cloudPhotos.filterAll', { count: items.value.length }) },
  { id: 'linked' as const, label: t('activity.cloudPhotos.filterLinked', { count: linkedCount.value }) }
])

const filteredItems = computed(() => {
  if (filterMode.value === 'unlinked') return items.value.filter(i => !i.linked)
  if (filterMode.value === 'linked') return items.value.filter(i => i.linked)
  return items.value
})

const visibleItems = computed(() => filteredItems.value.slice(0, visibleLimit.value))

watch(filterMode, () => {
  visibleLimit.value = 16
})

const selectableVisibleKeys = computed(() =>
  filteredItems.value.filter(i => !i.linked).map(i => i.key)
)

const allVisibleSelected = computed(() =>
  selectableVisibleKeys.value.length > 0
  && selectableVisibleKeys.value.every(k => selectedKeys.value.has(k))
)

const selectablePlaceItems = computed(() =>
  (props.events || [])
    .filter(ev => Boolean(ev.id) && !ev.is_activity)
    .map((ev) => {
      const timeStr = ev.timestamp?.includes('T') ? ev.timestamp.split('T')[1]?.slice(0, 5) : ev.timestamp || ''
      return {
        label: `[${timeStr}] ${ev.custom_title || ev.title} (${ev.journal_date})`,
        value: ev.id
      }
    })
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

const loadPhotos = async () => {
  isLoading.value = true
  loadError.value = ''
  try {
    const res = await $fetch<S3CloudPhotoListResponse>('/api/photos/s3-list', {
      query: { limit: 1000 }
    })
    prefix.value = res.prefix || ''
    items.value = res.items || []
    failedImageKeys.value = new Set()
    // 이미 연결되었거나 목록에서 없어진 키는 선택 해제
    const unlinkedKeySet = new Set(items.value.filter(i => !i.linked).map(i => i.key))
    const pruned = new Set<string>()
    for (const k of selectedKeys.value) {
      if (unlinkedKeySet.has(k)) pruned.add(k)
    }
    selectedKeys.value = pruned
    // 미연결이 0장이고 전체 사진은 있으면 자동으로 전체 탭으로 전환해 목록을 바로 보여줌
    if (filterMode.value === 'unlinked' && unlinkedKeySet.size === 0 && items.value.length > 0) {
      filterMode.value = 'all'
    }
  } catch (err: unknown) {
    loadError.value = toErrorMessage(err, t('activity.cloudPhotos.loadFailed'))
  } finally {
    isLoading.value = false
  }
}

const attachSelected = async (explicitEventId?: string) => {
  const keys = Array.from(selectedKeys.value)
  if (keys.length === 0) return

  isAttaching.value = true
  actionResultMsg.value = ''
  try {
    const res = await $fetch<{
      success: boolean
      newlyLinkedCount: number
      unmatchedCount: number
      message: string
    }>('/api/photos/scan-s3', {
      method: 'POST',
      body: {
        keys,
        eventId: explicitEventId || undefined,
        date: !explicitEventId && props.currentDate ? undefined : undefined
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
      emit('attached')
    }
  } catch (err: unknown) {
    notify.fromError(err, t('activity.cloudPhotos.attachFailedTitle'))
  } finally {
    isAttaching.value = false
  }
}

onMounted(() => {
  loadPhotos()
})
</script>

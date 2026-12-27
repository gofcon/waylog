<template>
  <div class="h-full overflow-y-auto custom-scrollbar">
    <UContainer as="section" class="py-4 lg:py-6 space-y-5">
      <!-- 상단 헤더: 현재 장소 정보 + GPS 새로고침 · 반경 선택 -->
      <header class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between border-b border-default pb-4">
        <div class="min-w-0 space-y-1.5">
          <div class="flex items-center gap-2 flex-wrap">
            <UIcon name="i-lucide-locate-fixed" class="size-5 text-primary shrink-0" />
            <h1 class="text-lg lg:text-xl font-bold text-highlighted truncate">
              {{ headerTitle }}
            </h1>
            <UBadge
              v-if="historyData?.place?.fromCache"
              size="xs"
              color="primary"
              variant="soft"
              icon="i-lucide-bookmark"
              :label="$t('here.savedPlaceBadge')"
            />
          </div>

          <p v-if="historyData?.place?.address" class="text-xs text-muted truncate">
            {{ historyData.place.address }}
          </p>

          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span v-if="coords" class="font-mono tabular-nums">
              {{ coords.lat.toFixed(5) }}, {{ coords.lng.toFixed(5) }}
            </span>
            <UBadge
              v-if="isManualLocation"
              size="xs"
              color="info"
              variant="subtle"
              icon="i-lucide-move"
              :label="$t('here.manualLocationBadge')"
            />
            <UBadge
              v-else-if="coords?.accuracy"
              size="xs"
              color="neutral"
              variant="subtle"
              :label="$t('here.accuracy', { meters: Math.round(coords.accuracy) })"
            />
            <UBadge
              v-if="pending && historyData"
              size="xs"
              color="primary"
              variant="subtle"
              icon="i-lucide-loader-circle"
              :label="$t('here.updating')"
              :ui="{ leadingIcon: 'animate-spin' }"
            />
            <span v-else-if="!gpsError" class="text-toned">
              {{ $t('here.subtitle') }}
            </span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <!-- 반경 선택 -->
          <div
            class="inline-flex items-center rounded-lg border border-default bg-muted/50 p-0.5"
            role="group"
            :aria-label="$t('here.radiusLabel')"
          >
            <UButton
              v-for="opt in RADIUS_OPTIONS"
              :key="opt.value"
              size="xs"
              :color="radius === opt.value ? 'primary' : 'neutral'"
              :variant="radius === opt.value ? 'solid' : 'ghost'"
              :label="opt.label"
              @click="radius = opt.value"
            />
          </div>

          <UButton
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-refresh-cw"
            :loading="locating"
            :label="$t('here.refreshGps')"
            @click="detectCurrentLocation"
          />
        </div>
      </header>

      <!-- GPS 감지 중 -->
      <GLoading
        v-if="locating && !coords"
        variant="block"
        class="py-16"
        :label="$t('here.locating')"
      />

      <!-- GPS 오류 안내 -->
      <UAlert
        v-else-if="gpsError"
        color="warning"
        variant="soft"
        icon="i-lucide-map-pin-off"
        :title="$t('here.gpsErrorTitle')"
        :description="gpsError"
      >
        <template #actions>
          <UButton
            size="xs"
            color="warning"
            variant="solid"
            icon="i-lucide-refresh-cw"
            :label="$t('here.retryGps')"
            @click="detectCurrentLocation"
          />
        </template>
      </UAlert>

      <!-- 조회 오류 안내 -->
      <UAlert
        v-else-if="fetchError"
        color="error"
        variant="soft"
        icon="i-lucide-alert-circle"
        :title="$t('here.loadErrorTitle')"
        :description="toErrorMessage(fetchError)"
      >
        <template #actions>
          <UButton
            size="xs"
            color="error"
            variant="solid"
            :label="$t('here.retryGps')"
            @click="refresh()"
          />
        </template>
      </UAlert>

      <!-- 결과 본문 -->
      <template v-else-if="coords">
        <!-- 요약 지표 -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div class="rounded-xl border border-default bg-default p-3 space-y-1">
            <GIconText
              icon="i-lucide-footprints"
              icon-class="text-primary"
              :label="$t('here.stats.visits')"
              class="text-xs text-muted"
            />
            <p class="text-lg font-bold text-highlighted tabular-nums">
              {{ $t('here.stats.visitsValue', { count: stats.totalVisits }) }}
            </p>
            <p v-if="stats.uniqueDays > 0" class="text-[11px] text-muted">
              {{ $t('here.stats.uniqueDays', { days: stats.uniqueDays }) }}
              <template v-if="stats.totalDurationMinutes > 0">
                · {{ formatDuration(stats.totalDurationMinutes) }}
              </template>
            </p>
          </div>

          <div class="rounded-xl border border-default bg-default p-3 space-y-1">
            <GIconText
              icon="i-lucide-calendar-clock"
              icon-class="text-info"
              :label="$t('here.stats.firstLast')"
              class="text-xs text-muted"
            />
            <p class="text-sm font-semibold text-highlighted tabular-nums">
              {{ stats.lastVisitAt ? formatShortDate(stats.lastVisitAt) : '-' }}
            </p>
            <p class="text-[11px] text-muted tabular-nums">
              {{ stats.firstVisitAt ? $t('here.stats.firstVisit', { date: formatShortDate(stats.firstVisitAt) }) : $t('here.stats.noRecord') }}
            </p>
          </div>

          <div class="rounded-xl border border-default bg-default p-3 space-y-1">
            <GIconText
              icon="i-lucide-images"
              icon-class="text-success"
              :label="$t('here.stats.photos')"
              class="text-xs text-muted"
            />
            <p class="text-lg font-bold text-highlighted tabular-nums">
              {{ $t('here.stats.photosValue', { count: stats.totalPhotos }) }}
            </p>
            <p class="text-[11px] text-muted">
              {{ $t('here.stats.radiusHint', { radius: formatDistance(radius) }) }}
            </p>
          </div>

          <div class="rounded-xl border border-default bg-default p-3 space-y-1">
            <GIconText
              icon="i-lucide-sticky-note"
              icon-class="text-warning"
              :label="$t('here.stats.memos')"
              class="text-xs text-muted"
            />
            <p class="text-lg font-bold text-highlighted tabular-nums">
              {{ $t('here.stats.memosValue', { count: stats.totalLinkedItems }) }}
            </p>
            <p v-if="stats.totalAmount > 0" class="text-[11px] font-medium text-warning tabular-nums">
              {{ formatAmount(stats.totalAmount) }}
            </p>
            <p v-else class="text-[11px] text-muted">
              {{ $t('here.stats.memosSub') }}
            </p>
          </div>
        </div>

        <!-- 지도 + 탭 콘텐츠 (데스크톱 2열, 모바일 1열) -->
        <div class="flex flex-col lg:flex-row gap-5 items-start">
          <!-- 미니 지도 -->
          <aside class="w-full lg:w-80 lg:shrink-0 lg:sticky lg:top-4 space-y-2">
            <div class="h-52 lg:h-72">
              <ClientOnly>
                <HereLocationMap
                  :lat="coords.lat"
                  :lng="coords.lng"
                  :radius="radius"
                  :visits="visits"
                  :focused-visit-id="focusedVisitId"
                  :fit-trigger="mapFitTrigger"
                  @select-visit="focusVisit"
                  @move-location="handleMapMoveLocation"
                />
                <template #fallback>
                  <GLoading class="h-full" :label="$t('activity.workspace.loadingMap')" />
                </template>
              </ClientOnly>
            </div>
            <p class="text-[11px] text-muted px-1">
              {{ $t('here.mapHint', { radius: formatDistance(radius) }) }}
            </p>
          </aside>

          <!-- 기록 탭 영역 -->
          <div class="flex-1 min-w-0 w-full space-y-4">
            <UTabs
              v-model="activeTab"
              :items="tabItems"
              :content="false"
              size="sm"
            />

            <GLoading
              v-if="pending && !historyData"
              variant="block"
              class="py-12"
              :label="$t('here.loadingHistory')"
            />

            <!-- 탭 1: 방문 타임라인 -->
            <template v-else-if="activeTab === 'visits'">
              <div
                v-if="visits.length === 0"
                class="rounded-xl border border-dashed border-default p-8 text-center space-y-3"
              >
                <UIcon name="i-lucide-map-pin" class="size-8 text-dimmed mx-auto" />
                <div class="space-y-1">
                  <p class="text-sm font-semibold text-highlighted">
                    {{ $t('here.emptyVisitsTitle') }}
                  </p>
                  <p class="text-xs text-muted">
                    {{ $t('here.emptyVisitsDesc', { radius: formatDistance(radius) }) }}
                  </p>
                </div>
                <UButton
                  v-if="radius < 500"
                  size="xs"
                  color="primary"
                  variant="soft"
                  icon="i-lucide-radar"
                  :label="$t('here.expandRadius', { radius: '500m' })"
                  @click="radius = 500"
                />
              </div>

              <div v-else class="space-y-3">
                <article
                  v-for="visit in visits"
                  :id="`here-visit-${visit.id}`"
                  :key="visit.id"
                  class="rounded-xl border bg-default p-3.5 lg:p-4 space-y-3 transition-colors"
                  :class="focusedVisitId === visit.id ? 'border-primary ring-1 ring-primary/30' : 'border-default'"
                  @click="focusedVisitId = visit.id"
                >
                  <!-- 방문 상단: 날짜 · 시각 · 체류시간 · 일기 이동 -->
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0 space-y-1">
                      <div class="flex flex-wrap items-center gap-1.5 text-xs">
                        <span class="font-bold text-highlighted tabular-nums">
                          {{ formatVisitDate(visit.journal_date) }}
                        </span>
                        <span class="font-mono text-toned tabular-nums">
                          {{ formatTime(visit.timestamp) }}
                          <template v-if="visit.end_time">
                            ~ {{ formatTime(visit.end_time) }}
                          </template>
                        </span>
                        <UBadge
                          v-if="visit.duration_minutes && visit.duration_minutes > 0"
                          size="xs"
                          color="primary"
                          variant="subtle"
                          :label="formatDuration(visit.duration_minutes)"
                        />
                        <UBadge
                          size="xs"
                          color="neutral"
                          variant="subtle"
                          :label="formatDistance(visit.distance_meters)"
                        />
                      </div>

                      <div class="flex items-center gap-2 min-w-0">
                        <UAvatar
                          v-if="visit.user_name || visit.user_image"
                          :src="visit.user_image || undefined"
                          :alt="visit.user_name || ''"
                          size="2xs"
                        />
                        <h2 class="text-sm font-semibold text-highlighted truncate">
                          {{ visit.display_title }}
                        </h2>
                      </div>
                    </div>

                    <UButton
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-book-open"
                      :label="$t('here.openJournal')"
                      :to="`/diary?date=${visit.journal_date}`"
                      @click.stop
                    />
                  </div>

                  <!-- 방문 메모/설명 -->
                  <p v-if="visit.description" class="text-xs text-toned whitespace-pre-line">
                    {{ visit.description }}
                  </p>

                  <!-- 방문 중 찍은 사진 썸네일 -->
                  <div v-if="visit.photos.length > 0" class="grid grid-cols-3 lg:grid-cols-6 gap-1.5">
                    <button
                      v-for="(photo, idx) in visit.photos.slice(0, 6)"
                      :key="photo.id"
                      type="button"
                      class="relative aspect-square rounded-lg overflow-hidden bg-muted border border-default cursor-pointer group"
                      @click.stop="openLightbox(visit.photos, idx, visit.display_title)"
                    >
                      <NuxtImg
                        provider="none"
                        :src="photo.url"
                        :alt="photo.caption || photo.original_name"
                        loading="lazy"
                        class="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <span
                        v-if="idx === 5 && visit.photos.length > 6"
                        class="absolute inset-0 bg-black/55 text-white text-xs font-bold flex items-center justify-center"
                      >
                        +{{ visit.photos.length - 6 }}
                      </span>
                    </button>
                  </div>

                  <!-- 해당 방문에 연결된 메모 · 메시지 · 지출 -->
                  <div
                    v-if="visit.linked_items.length > 0"
                    class="border-t border-muted pt-2.5 space-y-1.5"
                  >
                    <div
                      v-for="item in visit.linked_items"
                      :key="item.id"
                      class="flex items-start justify-between gap-2 text-xs rounded-lg bg-muted/40 px-2.5 py-1.5"
                    >
                      <div class="flex items-start gap-2 min-w-0">
                        <UIcon
                          :name="getMessageSourceIcon(item)"
                          class="size-3.5 text-muted shrink-0 mt-0.5"
                        />
                        <div class="min-w-0">
                          <p class="font-medium text-default break-words">
                            {{ item.title }}
                          </p>
                          <p
                            v-if="item.description && item.description !== item.title"
                            class="text-[11px] text-muted line-clamp-2 whitespace-pre-line mt-0.5"
                          >
                            {{ item.description }}
                          </p>
                        </div>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <UBadge
                          v-if="item.amount"
                          size="xs"
                          color="warning"
                          variant="soft"
                          :label="formatAmount(item.amount)"
                        />
                        <span class="text-[11px] text-dimmed font-mono tabular-nums">
                          {{ formatTime(item.timestamp) }}
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </template>

            <!-- 탭 2: 사진 갤러리 -->
            <template v-else-if="activeTab === 'photos'">
              <div
                v-if="photos.length === 0"
                class="rounded-xl border border-dashed border-default p-8 text-center space-y-1"
              >
                <UIcon name="i-lucide-image-off" class="size-8 text-dimmed mx-auto" />
                <p class="text-sm font-semibold text-highlighted">
                  {{ $t('here.emptyPhotosTitle') }}
                </p>
                <p class="text-xs text-muted">
                  {{ $t('here.emptyPhotosDesc') }}
                </p>
              </div>

              <div v-else class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  v-for="(photo, idx) in photos"
                  :key="photo.id"
                  type="button"
                  class="group text-left rounded-xl overflow-hidden border border-default bg-default cursor-pointer flex flex-col"
                  @click="openLightbox(photos, idx, photo.visit_title || headerTitle)"
                >
                  <div class="aspect-square w-full bg-muted overflow-hidden">
                    <NuxtImg
                      provider="none"
                      :src="photo.url"
                      :alt="photo.caption || photo.original_name"
                      loading="lazy"
                      class="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <div class="p-2 space-y-0.5 min-w-0">
                    <p class="text-[11px] font-semibold text-highlighted tabular-nums truncate">
                      {{ photo.journal_date }}
                    </p>
                    <p v-if="photo.caption || photo.visit_title" class="text-[11px] text-muted truncate">
                      {{ photo.caption || photo.visit_title }}
                    </p>
                  </div>
                </button>
              </div>
            </template>

            <!-- 탭 3: 메모 · 지출 모아보기 -->
            <template v-else-if="activeTab === 'memos'">
              <div
                v-if="allMemoItems.length === 0"
                class="rounded-xl border border-dashed border-default p-8 text-center space-y-1"
              >
                <UIcon name="i-lucide-sticky-note" class="size-8 text-dimmed mx-auto" />
                <p class="text-sm font-semibold text-highlighted">
                  {{ $t('here.emptyMemosTitle') }}
                </p>
                <p class="text-xs text-muted">
                  {{ $t('here.emptyMemosDesc') }}
                </p>
              </div>

              <div v-else class="space-y-2.5">
                <article
                  v-for="item in allMemoItems"
                  :key="item.id"
                  class="rounded-xl border border-default bg-default p-3.5 space-y-1.5"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-start gap-2 min-w-0">
                      <UIcon
                        :name="getMessageSourceIcon(item)"
                        class="size-4 text-primary shrink-0 mt-0.5"
                      />
                      <div class="min-w-0 space-y-0.5">
                        <p class="text-sm font-semibold text-highlighted break-words">
                          {{ item.title }}
                        </p>
                        <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted tabular-nums">
                          <span>{{ formatVisitDate(item.journal_date) }}</span>
                          <span class="font-mono">{{ formatTime(item.timestamp) }}</span>
                          <span v-if="item.visit_title" class="truncate">· {{ item.visit_title }}</span>
                        </div>
                      </div>
                    </div>

                    <div class="flex items-center gap-1.5 shrink-0">
                      <UBadge
                        v-if="item.amount"
                        size="xs"
                        color="warning"
                        variant="soft"
                        :label="formatAmount(item.amount)"
                      />
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="ghost"
                        icon="i-lucide-book-open"
                        :aria-label="$t('here.openJournal')"
                        :to="`/diary?date=${item.journal_date}`"
                      />
                    </div>
                  </div>

                  <p
                    v-if="item.description && item.description !== item.title"
                    class="text-xs text-toned whitespace-pre-line pl-6"
                  >
                    {{ item.description }}
                  </p>
                </article>
              </div>
            </template>
          </div>
        </div>
      </template>
    </UContainer>

    <!-- 사진 라이트박스 -->
    <PhotoLightboxModal
      :is-open="lightboxOpen"
      :photos="lightboxPhotos"
      :initial-index="lightboxIndex"
      :place-title="lightboxTitle"
      readonly
      @close="lightboxOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { EventPhoto, HereHistoryResponse, HereLinkedItem } from '#shared/types/domain'

definePageMeta({
  auth: true,
  panels: {
    left: false,
    right: false
  }
})

const { t, locale } = useI18n()

const RADIUS_OPTIONS = [
  { value: 50, label: '50m' },
  { value: 100, label: '100m' },
  { value: 200, label: '200m' },
  { value: 500, label: '500m' },
  { value: 1000, label: '1km' }
] as const

const coords = ref<{ lat: number, lng: number, accuracy?: number } | null>(null)
const isManualLocation = ref(false)
const mapFitTrigger = ref(0)
const radius = ref<number>(150)
const locating = ref(false)
const gpsError = ref<string | null>(null)
const activeTab = ref<'visits' | 'photos' | 'memos'>('visits')
const focusedVisitId = ref<string | null>(null)

// 라이트박스 상태
const lightboxOpen = ref(false)
const lightboxPhotos = ref<EventPhoto[]>([])
const lightboxIndex = ref(0)
const lightboxTitle = ref('')

const openLightbox = (list: EventPhoto[], index: number, title: string) => {
  lightboxPhotos.value = list
  lightboxIndex.value = index
  lightboxTitle.value = title
  lightboxOpen.value = true
}

const fetchQuery = computed(() => {
  if (!coords.value) return undefined
  return {
    lat: coords.value.lat.toFixed(6),
    lng: coords.value.lng.toFixed(6),
    radius: radius.value
  }
})

const { data: historyData, pending, error: fetchError, refresh } = useLazyFetch<HereHistoryResponse>('/api/places/here', {
  query: fetchQuery,
  immediate: false
})

watch(fetchQuery, (q) => {
  if (q) refresh()
})

const detectCurrentLocation = () => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    gpsError.value = t('here.errors.unsupported')
    return
  }

  locating.value = true
  gpsError.value = null

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      coords.value = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy
      }
      isManualLocation.value = false
      mapFitTrigger.value += 1
      locating.value = false
    },
    (err) => {
      locating.value = false
      switch (err.code) {
        case err.PERMISSION_DENIED:
          gpsError.value = t('here.errors.permissionDenied')
          break
        case err.POSITION_UNAVAILABLE:
          gpsError.value = t('here.errors.unavailable')
          break
        case err.TIMEOUT:
          gpsError.value = t('here.errors.timeout')
          break
        default:
          gpsError.value = t('here.errors.unknown')
      }
    },
    {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 30000
    }
  )
}

const handleMapMoveLocation = (next: { lat: number, lng: number }) => {
  coords.value = { lat: next.lat, lng: next.lng }
  isManualLocation.value = true
  focusedVisitId.value = null
}

onMounted(() => {
  radius.value = 100
  detectCurrentLocation()
})

const visits = computed(() => historyData.value?.visits || [])
const photos = computed(() => historyData.value?.photos || [])
const stats = computed(() => historyData.value?.stats || {
  totalVisits: 0,
  uniqueDays: 0,
  totalDurationMinutes: 0,
  totalPhotos: 0,
  totalLinkedItems: 0,
  totalAmount: 0,
  firstVisitAt: null,
  lastVisitAt: null
})

const allMemoItems = computed<HereLinkedItem[]>(() => {
  const fromVisits = visits.value.flatMap(v => v.linked_items)
  const nearby = historyData.value?.nearbyItems || []
  return [...fromVisits, ...nearby].sort((a, b) =>
    String(b.timestamp).localeCompare(String(a.timestamp))
  )
})

const headerTitle = computed(() => {
  if (historyData.value?.place?.title) return historyData.value.place.title
  return t('here.title')
})

const tabItems = computed(() => [
  {
    value: 'visits',
    label: `${t('here.tabs.visits')} (${visits.value.length})`,
    icon: 'i-lucide-clock'
  },
  {
    value: 'photos',
    label: `${t('here.tabs.photos')} (${photos.value.length})`,
    icon: 'i-lucide-images'
  },
  {
    value: 'memos',
    label: `${t('here.tabs.memos')} (${allMemoItems.value.length})`,
    icon: 'i-lucide-sticky-note'
  }
])

const focusVisit = (id: string) => {
  focusedVisitId.value = id
  activeTab.value = 'visits'
  nextTick(() => {
    const el = document.getElementById(`here-visit-${id}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
}

const formatTime = (iso?: string | null) => {
  if (!iso) return ''
  const d = dayjs(iso)
  return d.isValid() ? d.format('HH:mm') : ''
}

const formatShortDate = (iso?: string | null) => {
  if (!iso) return '-'
  const d = dayjs(iso)
  return d.isValid() ? d.format('YYYY-MM-DD') : iso.slice(0, 10)
}

const formatVisitDate = (dateStr: string) => {
  const d = dayjs(dateStr)
  if (!d.isValid()) return dateStr
  const weekday = new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(d.toDate())
  return `${dateStr} (${weekday})`
}

const formatDuration = (minutes: number) => {
  if (minutes < 60) return t('here.durationMinutes', { m: minutes })
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m > 0 ? t('here.durationHoursMinutes', { h, m }) : t('here.durationHours', { h })
}

const formatDistance = (meters: number) => {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)}km`
  return `${Math.round(meters)}m`
}

const formatAmount = (amount: number) => {
  return `${new Intl.NumberFormat(locale.value).format(amount)}${t('here.currencyUnit')}`
}
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden px-3">
    <!-- 헤더 툴바 -->
    <div class="shrink-0 py-2.5 border-b border-default flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0">
        <GIconText
          as="h3"
          icon="i-lucide-mountain"
          icon-class="text-primary-strong"
          class="font-bold text-sm text-highlighted"
        >
          {{ $t('activity.altitude.title') }}
        </GIconText>
        <UBadge
          v-if="filteredPoints.length > 0"
          color="primary"
          variant="subtle"
          size="xs"
          class="tabular-nums"
        >
          {{ $t('activity.altitude.pointCount', { count: f.number(filteredPoints.length) }) }}
        </UBadge>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <USelect
          v-if="deviceOptions.length > 2"
          v-model="selectedDevice"
          :items="deviceOptions"
          size="xs"
          class="w-36"
          :aria-label="$t('activity.altitude.deviceFilterAria')"
        />
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-refresh-cw"
          :loading="pending"
          :aria-label="$t('activity.altitude.refresh')"
          @click="refresh()"
        >
          {{ $t('activity.altitude.refresh') }}
        </UButton>
      </div>
    </div>

    <!-- 고도 요약 통계 바 -->
    <div
      v-if="stats"
      class="shrink-0 py-2 border-b border-muted grid grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-1.5 text-xs"
    >
      <div class="flex items-baseline justify-between lg:flex-col lg:items-start min-w-0">
        <span class="text-[11px] text-muted">{{ $t('activity.altitude.stats.max') }}</span>
        <strong class="text-highlighted font-bold tabular-nums">
          {{ formatMeters(stats.max) }}
          <span class="text-[10px] font-normal text-muted ml-1">{{ formatTimeShort(stats.maxTime) }}</span>
        </strong>
      </div>
      <div class="flex items-baseline justify-between lg:flex-col lg:items-start min-w-0">
        <span class="text-[11px] text-muted">{{ $t('activity.altitude.stats.min') }}</span>
        <strong class="text-highlighted font-bold tabular-nums">
          {{ formatMeters(stats.min) }}
          <span class="text-[10px] font-normal text-muted ml-1">{{ formatTimeShort(stats.minTime) }}</span>
        </strong>
      </div>
      <div class="flex items-baseline justify-between lg:flex-col lg:items-start min-w-0">
        <span class="text-[11px] text-muted">{{ $t('activity.altitude.stats.avg') }}</span>
        <strong class="text-default font-semibold tabular-nums">{{ formatMeters(stats.avg) }}</strong>
      </div>
      <div class="flex items-baseline justify-between lg:flex-col lg:items-start min-w-0">
        <span class="text-[11px] text-muted">{{ $t('activity.altitude.stats.gain') }}</span>
        <strong class="text-primary font-semibold tabular-nums">+{{ formatMeters(stats.gain) }}</strong>
      </div>
      <div class="flex items-baseline justify-between lg:flex-col lg:items-start min-w-0 col-span-2 lg:col-span-1">
        <span class="text-[11px] text-muted">{{ $t('activity.altitude.stats.loss') }}</span>
        <strong class="text-toned font-semibold tabular-nums">-{{ formatMeters(stats.loss) }}</strong>
      </div>
    </div>

    <!-- Nuxt UI UChart 영역 -->
    <div ref="chartWrapRef" class="relative flex-1 min-h-0 w-full py-3 flex flex-col">
      <GLoading
        v-if="pending && !data"
        class="h-full py-0"
        :label="$t('activity.altitude.loading')"
      />

      <!-- 고도 데이터 없음 -->
      <div
        v-else-if="chartData.length === 0"
        class="h-full flex flex-col items-center justify-center p-6 text-center"
      >
        <div class="w-12 h-12 rounded-2xl bg-elevated text-muted flex items-center justify-center mb-3">
          <UIcon name="i-lucide-mountain" class="text-2xl" />
        </div>
        <p class="font-bold text-sm text-default">
          {{ $t('activity.altitude.emptyTitle') }}
        </p>
        <p class="text-xs text-muted mt-1 max-w-sm">
          {{ $t('activity.altitude.emptyDesc') }}
        </p>
      </div>

      <!-- Nuxt UI 공식 UChart (X: 시간, Y: 고도 m) -->
      <UChart
        v-else
        type="area"
        :data="chartData"
        index="time"
        :categories="chartCategories"
        curve="monotone"
        :grid="true"
        :legend="false"
        :height="chartHeight"
        :format="formatMeters"
        :x-label="$t('activity.altitude.xLabel')"
        :y-label="$t('activity.altitude.yLabel')"
        :aria-label="$t('activity.altitude.chartAria')"
        class="w-full"
      >
        <template #tooltip="{ title }">
          <div v-if="tooltipItem(title)" class="space-y-0.5 text-xs min-w-[140px]">
            <div class="flex items-center justify-between gap-3">
              <strong class="text-primary font-bold text-sm tabular-nums">
                {{ formatMeters(tooltipItem(title)!.altitude) }}
              </strong>
              <span class="text-[11px] text-muted tabular-nums">
                {{ tooltipItem(title)!.fullTime }}
              </span>
            </div>
            <p v-if="tooltipItem(title)!.place" class="text-[11px] font-medium text-highlighted truncate max-w-[210px]">
              {{ tooltipItem(title)!.place }}
            </p>
            <div class="flex items-center gap-2 flex-wrap text-[10px] text-muted tabular-nums">
              <span v-if="tooltipItem(title)!.speedKmh !== null">
                {{ $t('activity.altitude.tooltip.speed', { speed: tooltipItem(title)!.speedKmh }) }}
              </span>
              <span v-if="tooltipItem(title)!.accuracy !== null">
                ±{{ Math.round(tooltipItem(title)!.accuracy!) }}m
              </span>
              <span v-if="tooltipItem(title)!.device" class="truncate">
                {{ tooltipItem(title)!.device }}
              </span>
            </div>
          </div>
        </template>
      </UChart>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { RefinedTimelineEvent } from '#shared/types/domain'
import type { ExportPoint } from '#shared/utils/exportData'

interface ExportLocationsResponse {
  count: number
  hasMore: boolean
  next: number | null
  points: ExportPoint[]
}

interface AltitudePoint {
  id: number
  ms: number
  altitude: number
  speed: number | null
  accuracy: number | null
  device: string
}

interface ChartDatum {
  time: string
  fullTime: string
  altitude: number
  place: string
  speedKmh: string | null
  accuracy: number | null
  device: string
}

const props = defineProps<{
  date: string
  fromDate?: string
  items: RefinedTimelineEvent[]
  selectedId?: string | null
}>()

const { t } = useI18n()
const f = useFormat()
const { syncVersion } = useActivitySync()

// 조회 쿼리: 헤더 날짜(또는 구간)를 그대로 사용
const queryParams = computed(() => {
  const to = props.date || dayjs().format('YYYY-MM-DD')
  const from = props.fromDate || to
  return {
    from,
    to,
    format: 'json',
    limit: 5000
  }
})

const { data, pending, refresh } = useLazyFetch<ExportLocationsResponse>('/api/export/locations', {
  query: queryParams,
  watch: [queryParams]
})

watch(syncVersion, () => {
  refresh()
})

// 기기 필터
const selectedDevice = ref('all')

const altitudePoints = computed<AltitudePoint[]>(() => {
  const raw = data.value?.points || []
  const list: AltitudePoint[] = []
  for (const pt of raw) {
    if (pt.altitude === null || pt.altitude === undefined || !Number.isFinite(pt.altitude)) continue
    const ms = Date.parse(pt.time)
    if (!Number.isFinite(ms)) continue
    list.push({
      id: pt.id,
      ms,
      altitude: pt.altitude,
      speed: pt.speed,
      accuracy: pt.accuracy,
      device: pt.device || ''
    })
  }
  return list.sort((a, b) => a.ms - b.ms || a.id - b.id)
})

const deviceOptions = computed(() => {
  const names = Array.from(new Set(altitudePoints.value.map(p => p.device).filter(Boolean)))
  return [
    { label: t('activity.altitude.allDevices'), value: 'all' },
    ...names.map(name => ({ label: name, value: name }))
  ]
})

watch(deviceOptions, (opts) => {
  if (!opts.some(o => o.value === selectedDevice.value)) {
    selectedDevice.value = 'all'
  }
})

const filteredPoints = computed(() => {
  if (selectedDevice.value === 'all') return altitudePoints.value
  return altitudePoints.value.filter(p => p.device === selectedDevice.value)
})

const isMultiDay = computed(() => {
  const pts = filteredPoints.value
  if (pts.length < 2) return false
  return pts[pts.length - 1]!.ms - pts[0]!.ms > 26 * 3600_000
})

// 고도 요약 통계 (원본 전체 포인트 기준, 3m 이상 변화만 누적 상승/하강으로 집계)
const GAIN_THRESHOLD_M = 3
const stats = computed(() => {
  const pts = filteredPoints.value
  if (!pts.length) return null
  let min = pts[0]!.altitude
  let max = pts[0]!.altitude
  let minTime = pts[0]!.ms
  let maxTime = pts[0]!.ms
  let sum = 0
  let gain = 0
  let loss = 0
  let anchor = pts[0]!.altitude

  for (const pt of pts) {
    sum += pt.altitude
    if (pt.altitude < min) {
      min = pt.altitude
      minTime = pt.ms
    }
    if (pt.altitude > max) {
      max = pt.altitude
      maxTime = pt.ms
    }
    const diff = pt.altitude - anchor
    if (Math.abs(diff) >= GAIN_THRESHOLD_M) {
      if (diff > 0) gain += diff
      else loss += -diff
      anchor = pt.altitude
    }
  }

  return {
    min,
    max,
    minTime,
    maxTime,
    avg: sum / pts.length,
    gain,
    loss
  }
})

// 특정 시각에 머물던 방문 장소 이름 찾기
const findPlaceAt = (ms: number): string => {
  for (const item of props.items) {
    const startMs = Date.parse(item.timestamp)
    if (!Number.isFinite(startMs)) continue
    const endMs = item.endTime ? Date.parse(item.endTime) : startMs + 10 * 60_000
    if (ms >= startMs && ms <= endMs) {
      return item.title
    }
  }
  return ''
}

// UChart용 데이터 (포인트가 많으면 최고/최저 피크를 보존하며 최대 120개로 간소화)
const MAX_CHART_POINTS = 120

const sampledPoints = computed<AltitudePoint[]>(() => {
  const pts = filteredPoints.value
  if (pts.length <= MAX_CHART_POINTS) return pts

  const bucketCount = Math.floor(MAX_CHART_POINTS / 2)
  const bucketSize = pts.length / bucketCount
  const picked: AltitudePoint[] = []

  for (let b = 0; b < bucketCount; b++) {
    const start = Math.floor(b * bucketSize)
    const end = Math.min(pts.length, Math.floor((b + 1) * bucketSize))
    if (start >= end) continue

    let minPt = pts[start]!
    let maxPt = pts[start]!
    for (let i = start + 1; i < end; i++) {
      const cur = pts[i]!
      if (cur.altitude < minPt.altitude) minPt = cur
      if (cur.altitude > maxPt.altitude) maxPt = cur
    }
    if (minPt.id === maxPt.id) {
      picked.push(minPt)
    } else if (minPt.ms <= maxPt.ms) {
      picked.push(minPt, maxPt)
    } else {
      picked.push(maxPt, minPt)
    }
  }
  return picked
})

const chartData = computed<ChartDatum[]>(() => {
  const seen = new Map<string, number>()
  const fmt = isMultiDay.value ? 'MM/DD HH:mm' : 'HH:mm'
  const fullFmt = isMultiDay.value ? 'MM/DD HH:mm:ss' : 'HH:mm:ss'

  return sampledPoints.value.map((pt) => {
    const baseLabel = dayjs(pt.ms).format(fmt)
    const count = seen.get(baseLabel) || 0
    seen.set(baseLabel, count + 1)
    const time = count === 0 ? baseLabel : dayjs(pt.ms).format(fullFmt)
    return {
      time,
      fullTime: dayjs(pt.ms).format(fullFmt),
      altitude: Math.round(pt.altitude * 10) / 10,
      place: findPlaceAt(pt.ms),
      speedKmh: pt.speed !== null && pt.speed > 0 ? (pt.speed * 3.6).toFixed(1) : null,
      accuracy: pt.accuracy,
      device: pt.device
    }
  })
})

const chartDataMap = computed(() => {
  const map = new Map<string, ChartDatum>()
  for (const row of chartData.value) {
    map.set(row.time, row)
  }
  return map
})

const tooltipItem = (title?: string) => (title ? chartDataMap.value.get(title) : undefined)

const chartCategories = computed(() => [
  { key: 'altitude', label: t('activity.altitude.yLabel'), color: 'primary' }
])

// 컨테이너 높이에 맞춰 UChart 높이 동적 계산
const chartWrapRef = ref<HTMLElement | null>(null)
const chartHeight = ref(340)

let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  const el = chartWrapRef.value
  if (!el || typeof ResizeObserver === 'undefined') return
  const updateHeight = () => {
    const rect = el.getBoundingClientRect()
    if (rect.height > 0) {
      chartHeight.value = Math.max(220, Math.floor(rect.height - 28))
    }
  }
  updateHeight()
  resizeObserver = new ResizeObserver(updateHeight)
  resizeObserver.observe(el)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
})

const formatMeters = (val: number) => `${Math.round(val).toLocaleString()} m`
const formatTimeShort = (ms: number) => dayjs(ms).format(isMultiDay.value ? 'MM/DD HH:mm' : 'HH:mm')
</script>

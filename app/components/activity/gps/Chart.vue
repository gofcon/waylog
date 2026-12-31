<template>
  <section class="flex flex-col gap-2 min-h-0">
    <div class="shrink-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
      <UTabs
        v-model="metric"
        :items="metricItems"
        :content="false"
        size="xs"
        :aria-label="$t('activity.gps.chart.metricAria')"
      />
      <dl class="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <div v-for="stat in stats" :key="stat.key" class="flex items-baseline gap-1">
          <dt class="text-muted">
            {{ $t(`activity.gps.chart.${stat.key}`) }}
          </dt>
          <dd class="font-semibold text-default tabular-nums">
            {{ stat.value }}
            <span v-if="stat.time" class="font-normal text-muted">{{ stat.time }}</span>
          </dd>
        </div>
      </dl>
    </div>

    <div ref="chartWrapRef" class="flex-1 min-h-0 w-full">
      <p v-if="!samples.length" class="h-full flex items-center justify-center text-xs text-muted">
        {{ $t('activity.gps.chart.empty', { metric: metricLabel }) }}
      </p>
      <UChart
        v-else
        :key="metric"
        type="area"
        :data="chartData"
        index="time"
        :categories="[{ key: 'value', label: metricLabel, color: METRICS[metric].color }]"
        :curve="metric === 'altitude' ? 'monotone' : 'linear'"
        :legend="false"
        :height="chartHeight"
        :format="METRICS[metric].format"
        :x-label="$t('activity.gps.chart.xLabel')"
        :y-label="$t(`activity.gps.chart.${metric}Axis`)"
        :aria-label="$t('activity.gps.chart.aria', { metric: metricLabel })"
        class="w-full"
        @focus-change="onFocus($event?.datum?.x)"
      >
        <template #tooltip="{ title }">
          <div v-if="pointByTime.get(title || '')" class="space-y-0.5 text-xs min-w-36">
            <div class="flex items-center justify-between gap-3 tabular-nums">
              <strong class="text-highlighted">{{ tooltipValue(pointByTime.get(title || '')!) }}</strong>
              <span class="text-muted">{{ title }}</span>
            </div>
            <p v-if="placeAt(pointByTime.get(title || '')!.ms)" class="font-medium text-highlighted truncate max-w-52">
              {{ placeAt(pointByTime.get(title || '')!.ms) }}
            </p>
            <p class="text-muted tabular-nums">
              {{ tooltipDetails(pointByTime.get(title || '')!) }}
            </p>
          </div>
        </template>
      </UChart>
    </div>
  </section>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { TrackPoint } from '#shared/utils/gpsTrack'

type Metric = 'altitude' | 'speed' | 'battery'

const props = defineProps<{
  track: TrackPoint[]
  timeFormat: string
  /** 그 시각에 머물던 장소 이름 */
  placeAt: (ms: number) => string
}>()

const emit = defineEmits<{
  /** 그래프에서 가리킨 지점 */
  focus: [point: TrackPoint | null]
}>()

const { t } = useI18n()
const format = useGpsFormat()

const METRICS: Record<Metric, { icon: string, color: string, value: (p: TrackPoint) => number | null, format: (value: number) => string }> = {
  altitude: { icon: 'i-lucide-mountain', color: 'primary', value: p => p.altitude, format: format.meters },
  speed: { icon: 'i-lucide-gauge', color: 'info', value: p => p.speedKmh, format: value => format.speed(value) },
  battery: { icon: 'i-lucide-battery-medium', color: 'warning', value: p => p.battery, format: format.percent }
}

const metric = ref<Metric>('altitude')
const metricLabel = computed(() => t(`activity.gps.chart.${metric.value}`))
const metricItems = computed(() => (Object.keys(METRICS) as Metric[]).map(value => ({
  value, label: t(`activity.gps.chart.${value}`), icon: METRICS[value].icon
})))

interface Sample {
  point: TrackPoint
  value: number
}

const samples = computed<Sample[]>(() => props.track.flatMap((point) => {
  const value = METRICS[metric.value].value(point)
  return value === null || !Number.isFinite(value) ? [] : [{ point, value }]
}))

/** 이보다 작은 높이 변화는 누적 상승 · 하강에 넣지 않음 */
const CLIMB_THRESHOLD_M = 3

const stats = computed<{ key: string, value: string, time?: string }[]>(() => {
  const list = samples.value
  if (!list.length) return []
  const show = METRICS[metric.value].format
  const timeOf = (s: Sample) => dayjs(s.point.ms).format(props.timeFormat)
  const first = list[0]!
  const last = list[list.length - 1]!
  const min = list.reduce((a, b) => b.value < a.value ? b : a)
  if (metric.value === 'battery') {
    return [
      { key: 'first', value: show(first.value), time: timeOf(first) },
      { key: 'min', value: show(min.value), time: timeOf(min) },
      { key: 'last', value: show(last.value), time: timeOf(last) }
    ]
  }
  // 최고 속도는 위 요약에 있음 (기기가 잰 값 우선)
  if (metric.value === 'speed') return []
  const max = list.reduce((a, b) => b.value > a.value ? b : a)
  let gain = 0
  let loss = 0
  let anchor = first.value
  for (const { value } of list) {
    const diff = value - anchor
    if (Math.abs(diff) < CLIMB_THRESHOLD_M) continue
    if (diff > 0) gain += diff
    else loss -= diff
    anchor = value
  }
  return [
    { key: 'max', value: show(max.value), time: timeOf(max) },
    { key: 'min', value: show(min.value), time: timeOf(min) },
    { key: 'avg', value: show(list.reduce((sum, s) => sum + s.value, 0) / list.length) },
    { key: 'gain', value: show(gain) },
    { key: 'loss', value: show(loss) }
  ]
})

/** 점이 많으면 구간마다 최고 · 최저만 남김 */
const MAX_CHART_POINTS = 120
const sampled = computed<Sample[]>(() => {
  const list = samples.value
  if (list.length <= MAX_CHART_POINTS) return list
  const size = list.length / (MAX_CHART_POINTS / 2)
  const picked: Sample[] = []
  for (let start = 0; Math.floor(start) < list.length; start += size) {
    const bucket = list.slice(Math.floor(start), Math.max(Math.floor(start) + 1, Math.floor(start + size)))
    const min = bucket.reduce((a, b) => b.value < a.value ? b : a)
    const max = bucket.reduce((a, b) => b.value > a.value ? b : a)
    picked.push(...(min === max ? [min] : min.point.ms <= max.point.ms ? [min, max] : [max, min]))
  }
  return picked
})

const chartData = computed(() => {
  const seen = new Set<string>()
  return sampled.value.map(({ point, value }) => {
    let time = dayjs(point.ms).format(props.timeFormat)
    // 가로축 이름이 겹치면 한 칸으로 합쳐지므로 초까지 (그래도 같으면 번호까지) 붙임
    if (seen.has(time)) time = dayjs(point.ms).format(`${props.timeFormat}:ss`)
    if (seen.has(time)) time = `${time} #${point.id}`
    seen.add(time)
    return { time, value: Math.round(value * 10) / 10, point }
  })
})
const pointByTime = computed(() => new Map(chartData.value.map(row => [row.time, row.point])))

const tooltipValue = (point: TrackPoint) =>
  metric.value === 'speed' ? format.pointSpeed(point) : METRICS[metric.value].format(METRICS[metric.value].value(point) ?? 0)
const tooltipDetails = (point: TrackPoint) => [
  metric.value !== 'altitude' && point.altitude !== null ? format.meters(point.altitude) : '',
  metric.value !== 'speed' ? format.pointSpeed(point) : '',
  metric.value !== 'battery' && point.battery !== null ? format.percent(point.battery) : '',
  point.accuracy !== null ? `±${format.meters(point.accuracy)}` : ''
].filter(Boolean).join(' · ')

const onFocus = (time: unknown) => emit('focus', pointByTime.value.get(String(time ?? '')) ?? null)
watch([metric, () => props.track], () => emit('focus', null))

const chartWrapRef = ref<HTMLElement | null>(null)
const chartHeight = ref(200)
let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  if (!chartWrapRef.value) return
  resizeObserver = new ResizeObserver(([entry]) => {
    if (entry) chartHeight.value = Math.max(140, Math.floor(entry.contentRect.height))
  })
  resizeObserver.observe(chartWrapRef.value)
})
onBeforeUnmount(() => resizeObserver?.disconnect())
</script>

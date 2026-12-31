<template>
  <div class="flex flex-col gap-2">
    <dl class="grid grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-1.5 text-xs">
      <div
        v-for="item in items"
        :key="item.key"
        class="flex items-baseline justify-between lg:flex-col lg:items-start min-w-0"
      >
        <dt class="text-muted">
          {{ $t(`activity.gps.summary.${item.key}`) }}
        </dt>
        <dd class="font-bold text-highlighted tabular-nums lg:text-sm">
          {{ item.value }}
          <span v-if="item.note" class="font-normal text-xs text-muted">{{ item.note }}</span>
          <GHint v-if="item.hint" :text="item.hint" />
        </dd>
      </div>
    </dl>

    <ul v-if="summary.modes.length" class="flex flex-wrap gap-x-4 gap-y-1 text-xs" :aria-label="$t('activity.gps.summary.modes')">
      <li v-for="mode in summary.modes" :key="mode.type || ''" class="flex items-center gap-1.5">
        <GIconText :icon="getTransportInfo(mode.type).icon" icon-class="text-muted" class="text-toned">
          {{ $t(`activity.node.transport.${getTransportInfo(mode.type).labelKey}`) }}
        </GIconText>
        <span class="tabular-nums text-default">{{ format.distance(mode.meters) }} · {{ format.duration(mode.minutes) }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import { fastestPoint, summarizeMoves, type MoveItem, type TrackPoint } from '#shared/utils/gpsTrack'
import { getTransportInfo } from '~/utils/nodeColor'

const props = defineProps<{
  track: TrackPoint[]
  /** 내 방문 · 이동 */
  moves: MoveItem[]
  timeFormat: string
}>()

const { t } = useI18n()
const format = useGpsFormat()

const summary = computed(() => summarizeMoves(props.moves, props.track))
const items = computed<{ key: string, value: string, note?: string, hint?: string }[]>(() => {
  const { meters, minutes, stayMinutes } = summary.value
  const fastest = fastestPoint(props.track)
  return [
    { key: 'distance', value: format.distance(meters) },
    { key: 'moving', value: format.duration(minutes) },
    { key: 'stay', value: stayMinutes ? format.duration(stayMinutes) : '-' },
    { key: 'average', value: minutes ? format.speed(meters / 1000 / (minutes / 60)) : '-' },
    {
      key: 'max',
      value: fastest ? format.pointSpeed(fastest) : '-',
      note: fastest ? dayjs(fastest.ms).format(props.timeFormat) : undefined,
      hint: fastest ? t(`activity.gps.summary.${fastest.speedEstimated ? 'estimatedHint' : 'measuredHint'}`) : undefined
    }
  ]
})
</script>

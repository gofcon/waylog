<template>
  <!-- 장소 창의 머리: 이름 · 시각 · 원본 이름과 주소. 앱의 기록이라 보기만 함 -->
  <div class="min-w-0 flex-1">
    <h2 class="text-lg font-semibold text-highlighted break-words">
      {{ displayName }}
    </h2>
    <p class="mt-1 text-xs text-muted tabular-nums">
      {{ timeLine }}
    </p>
    <p v-if="sourceLine" class="text-xs text-muted break-words">
      {{ sourceLine }}
    </p>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { RefinedTimelineEvent, TimelineEvent } from '#shared/types/domain'

const props = defineProps<{ place: TimelineEvent | RefinedTimelineEvent }>()

const { t } = useI18n()

const displayName = computed(() => props.place.custom_title || props.place.title)

const timeLine = computed(() => {
  const start = dayjs(props.place.timestamp)
  const minutes = props.place.duration_minutes || 0
  if (minutes <= 0) return start.format('HH:mm')
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const duration = h === 0
    ? t('activity.placeContents.duration.minutes', { m })
    : m === 0 ? t('activity.placeContents.duration.hours', { h }) : t('activity.placeContents.duration.hoursMinutes', { h, m })
  return `${start.format('HH:mm')} – ${start.add(minutes, 'minute').format('HH:mm')} · ${duration}`
})
// 표시명을 따로 정했을 때만 원본 이름을 함께
const sourceLine = computed(() =>
  [displayName.value === props.place.title ? '' : props.place.title, props.place.description].filter(Boolean).join(' · ')
)
</script>

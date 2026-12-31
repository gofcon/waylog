<template>
  <div class="h-full flex flex-col overflow-y-auto lg:overflow-hidden px-3">
    <header class="shrink-0 py-2.5 border-b border-default flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0">
        <GIconText
          as="h3"
          icon="i-lucide-route"
          icon-class="text-primary-strong"
          class="font-bold text-sm text-highlighted"
        >
          {{ $t('activity.gps.title') }}
        </GIconText>
        <UBadge
          v-if="track.length"
          color="primary"
          variant="subtle"
          size="xs"
          class="tabular-nums"
        >
          {{ $t('activity.gps.pointCount', { count: f.number(track.length) }) }}
        </UBadge>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <USelect
          v-if="deviceOptions.length > 2"
          v-model="selectedDevice"
          :items="deviceOptions"
          size="xs"
          class="w-36"
          :aria-label="$t('activity.gps.deviceFilterAria')"
        />
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-refresh-cw"
          :loading="pending"
          :label="$t('activity.gps.refresh')"
          @click="refresh()"
        />
      </div>
    </header>

    <GLoading v-if="pending && !data" class="flex-1 py-0" :label="$t('activity.gps.loading')" />

    <UEmpty
      v-else-if="!track.length"
      class="flex-1"
      variant="naked"
      icon="i-lucide-route-off"
      :title="$t('activity.gps.emptyTitle')"
      :description="$t('activity.gps.emptyDesc')"
    />

    <template v-else>
      <UAlert
        v-if="data?.hasMore"
        class="shrink-0 mt-2"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :description="$t('activity.gps.truncated', { count: f.number(data.points.length) })"
      />
      <ActivityGpsSummary
        class="shrink-0 py-2.5"
        :track="track"
        :moves="myItems"
        :time-format="timeFormat"
      />
      <ClientOnly>
        <ActivityGpsMap
          class="shrink-0 h-80 lg:h-auto lg:shrink lg:flex-1 lg:min-h-0"
          :track="track"
          :focused="focusedPoint"
          :time-format="timeFormat"
        />
      </ClientOnly>
      <ActivityGpsChart
        class="shrink-0 h-72 lg:h-[38%] py-3"
        :track="track"
        :time-format="timeFormat"
        :place-at="placeAt"
        @focus="focusedPoint = $event"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import type { TrackPoint } from '#shared/utils/gpsTrack'

// 활동 > GPS: 앱이 기록한 GPS 원본의 실제 경로 · 속도 · 고도. 방문 장소는 발자취(/activity/location)
definePageMeta({
  auth: true,
  panels: { left: false, right: false }
})

const f = useFormat()
const { user } = useAuth()
// 이동 수단별 요약과 그 시각의 장소 이름에 씀
const { currentList, queryDate, queryFrom } = useActivityFeed('timeline')
const { data, pending, refresh, track, isMultiDay, deviceOptions, selectedDevice } = useGpsTrack(queryDate, queryFrom)

/** GPS 원본은 내 것만 받으므로 다른 구성원의 방문은 뺌 */
const myItems = computed(() => currentList.value.filter(item => !item.user_id || item.user_id === user.value?.id))
const timeFormat = computed(() => isMultiDay.value ? 'MM/DD HH:mm' : 'HH:mm')
const focusedPoint = shallowRef<TrackPoint | null>(null)

const visits = computed(() => myItems.value.filter(item => !item.is_activity).map((item) => {
  const start = Date.parse(item.timestamp)
  return { start, end: start + (item.duration_minutes ?? 10) * 60_000, name: item.display_title || item.title }
}))
const placeAt = (ms: number) => visits.value.find(v => ms >= v.start && ms <= v.end)?.name || ''
</script>

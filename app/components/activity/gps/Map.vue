<template>
  <section class="relative overflow-hidden rounded-lg border border-default z-0" :aria-label="$t('activity.gps.map.aria')">
    <div ref="mapContainerRef" class="w-full h-full" />

    <p
      v-if="!lines.length"
      class="absolute top-3 left-1/2 -translate-x-1/2 z-1000 rounded-md bg-default px-3 py-1.5 text-xs text-muted border border-default"
    >
      {{ $t('activity.gps.map.empty') }}
    </p>

    <ul
      v-else
      class="absolute bottom-5 left-2 z-1000 flex flex-wrap gap-x-3 gap-y-0.5 max-w-[calc(100%-1rem)] rounded-md bg-default/90 border border-default px-2 py-1 text-xs text-toned"
    >
      <li v-for="item in legend" :key="item.id" class="flex items-center gap-1.5">
        <span class="w-4 border-t-3" :class="item.dashed && 'border-dashed'" :style="{ borderColor: item.color }" />
        {{ item.label }}
      </li>
    </ul>

    <UButton
      v-if="lines.length"
      class="absolute top-2.5 left-13 z-1000"
      size="xs"
      color="neutral"
      variant="outline"
      icon="i-lucide-maximize-2"
      :label="$t('activity.gps.map.fit')"
      @click="fit"
    />
  </section>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type * as LType from 'leaflet'
import { SPEED_BANDS, speedBandOf, type SpeedBand, type TrackPoint } from '#shared/utils/gpsTrack'
import { escapeMapHtml, useLeafletMap } from '~/composables/useLeafletMap'

const props = defineProps<{
  track: TrackPoint[]
  /** 그래프에서 가리킨 지점 */
  focused: TrackPoint | null
  timeFormat: string
}>()

const { t, locale } = useI18n()
const { mapContainerRef, ensureMap, fitPoints } = useLeafletMap(13)

type LineKind = SpeedBand | 'gap'
const LINE_COLORS: Record<LineKind, string> = {
  walk: 'var(--ui-success)',
  slow: 'var(--ui-info)',
  city: 'var(--ui-warning)',
  fast: 'var(--ui-error)',
  gap: 'var(--ui-text-dimmed)'
}

const legend = computed(() => [
  ...SPEED_BANDS.map(({ id }) => ({ id: id as LineKind, label: t(`activity.gps.map.band.${id}`), dashed: false })),
  { id: 'gap' as LineKind, label: t('activity.gps.map.gap'), dashed: true }
].filter(item => lines.value.some(line => line.kind === item.id)).map(item => ({ ...item, color: LINE_COLORS[item.id] })))

/** 속도 구간이 같은 이웃 선은 하나로 이음 */
const lines = computed(() => {
  const result: { kind: LineKind, latLngs: LType.LatLngTuple[] }[] = []
  for (const point of props.track) {
    if (!point.from) continue
    const kind: LineKind = point.hopKmh === null ? 'gap' : speedBandOf(point.hopKmh)
    const last = result[result.length - 1]
    const end = last?.latLngs[last.latLngs.length - 1]
    if (last && last.kind === kind && end![0] === point.from.lat && end![1] === point.from.lng) last.latLngs.push([point.lat, point.lng])
    else result.push({ kind, latLngs: [[point.from.lat, point.from.lng], [point.lat, point.lng]] })
  }
  return result
})

let routeLayer: LType.LayerGroup | null = null
let focusMarker: LType.CircleMarker | null = null

const fit = () => fitPoints(lines.value.length ? lines.value.flatMap(l => l.latLngs) : props.track.map(p => [p.lat, p.lng]), [36, 36], 16)

const draw = async () => {
  const ctx = await ensureMap()
  if (!ctx) return
  const { L, map } = ctx
  routeLayer ||= L.layerGroup().addTo(map)
  routeLayer.clearLayers()

  // 배경 지도의 도로와 구분되도록 흰 테두리를 먼저 깖
  for (const { kind, latLngs } of lines.value) {
    if (kind !== 'gap') L.polyline(latLngs, { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(routeLayer)
  }
  for (const { kind, latLngs } of lines.value) {
    L.polyline(latLngs, { color: LINE_COLORS[kind], weight: kind === 'gap' ? 3 : 4.5, dashArray: kind === 'gap' ? '4 8' : undefined, interactive: false }).addTo(routeLayer)
  }

  const first = props.track[0]
  const last = props.track[props.track.length - 1]
  const ends = first && last && lines.value.length ? [{ point: first, key: 'start' }, { point: last, key: 'end' }] : first ? [{ point: first, key: 'start' }] : []
  for (const { point, key } of ends) {
    L.circleMarker([point.lat, point.lng], { radius: 6, color: 'var(--ui-text-highlighted)', weight: 2.5, fillColor: 'var(--ui-bg)', fillOpacity: 1 })
      .bindTooltip(escapeMapHtml(`${t(`activity.gps.map.${key}`)} ${dayjs(point.ms).format(props.timeFormat)}`), { direction: 'top', offset: [0, -6] })
      .addTo(routeLayer)
  }
}

const showFocus = async () => {
  const ctx = await ensureMap()
  if (!ctx) return
  focusMarker?.remove()
  focusMarker = null
  const point = props.focused
  if (!point) return
  const { L, map } = ctx
  focusMarker = L.circleMarker([point.lat, point.lng], { radius: 9, color: '#fff', weight: 3, fillColor: 'var(--ui-primary)', fillOpacity: 1, interactive: false }).addTo(map)
  // 확대해서 보고 있을 때 화면 밖이면 그 지점이 보이게 옮김
  if (!map.getBounds().contains([point.lat, point.lng])) map.panTo([point.lat, point.lng])
}

onMounted(async () => {
  await nextTick()
  await draw()
  fit()
})
watch(() => props.track, async () => {
  await draw()
  fit()
})
watch(locale, draw)
watch(() => props.focused, showFocus)
</script>

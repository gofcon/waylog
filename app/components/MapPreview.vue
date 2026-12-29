<template>
  <section class="flex flex-col gap-2 pb-4 border-b border-default">
    <GBlockSectionHeader
      as="h3"
      :title="$t('diary.map.title')"
      icon="i-lucide-map"
      icon-class="text-primary"
      class="shrink-0"
      :ui="{ root: 'flex-nowrap gap-2', title: 'text-sm font-bold', actions: 'gap-1.5 shrink-0' }"
    >
      <template #actions>
        <span class="text-xs text-muted">
          {{ $t('diary.map.placeCount', { count: locationPoints.length }) }}
        </span>
        <UButton
          v-if="locationPoints.length > 0"
          size="xs"
          color="neutral"
          variant="subtle"
          icon="i-lucide-maximize-2"
          :title="$t('diary.map.fitBoundsTooltip')"
          @click="fitRouteBounds"
        >
          {{ $t('diary.map.fitBounds') }}
        </UButton>
      </template>
    </GBlockSectionHeader>

    <!-- 지도 컨테이너 (남은 세로 공간 자동 확장, 최소 300px/340px 보장) -->
    <div class="relative flex-1 min-h-[300px] lg:min-h-[340px] w-full rounded-lg overflow-hidden border border-default z-0">
      <div ref="mapContainerRef" class="w-full h-full" />

      <!-- 위치 기록 없음 오버레이 -->
      <div
        v-if="locationPoints.length === 0"
        class="absolute inset-0 bg-black/10 dark:bg-black/40 backdrop-blur-[1px] flex flex-col items-center justify-center text-xs text-muted pointer-events-none p-4 text-center"
      >
        <UIcon name="i-lucide-map-pin-off" class="text-xl mb-1 text-muted" />
        <p>{{ $t('diary.map.emptyTitle') }}</p>
        <p class="text-[10px] text-muted mt-0.5">
          {{ $t('diary.map.emptyDesc') }}
        </p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet'
import type { TimelineEvent } from '#shared/types/domain'
import { buildLeafletNodeMarkerHtml, getNodeColorInfo } from '~/utils/nodeColor'
import { DEFAULT_MAP_CENTER, escapeMapHtml, useLeafletMap } from '~/composables/useLeafletMap'

const { t, locale } = useI18n()
const { currentColor } = useActivityTheme()
const { mapContainerRef, ensureMap, getMap, fitPoints } = useLeafletMap(13, {
  routes: () => {
    const byOwner = new Map<string, [number, number][]>()
    for (const p of locationPoints.value) {
      const key = p.user_id || 'unassigned'
      if (!byOwner.has(key)) byOwner.set(key, [])
      byOwner.get(key)!.push([p.lat as number, p.lng as number])
    }
    return [...byOwner.values()]
  }
})

const props = defineProps<{
  events: TimelineEvent[]
}>()

const emit = defineEmits<{
  (e: 'refresh'): void
}>()

let markersLayer: LType.LayerGroup | null = null
let polylineLayers: LType.Polyline[] = []

const locationPoints = computed(() => {
  return props.events
    .filter(e => !e.is_activity && !e.is_path && typeof e.lat === 'number' && typeof e.lng === 'number' && !isNaN(e.lat) && !isNaN(e.lng) && (e.lat !== 0 || e.lng !== 0))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
})

const fitRouteBounds = () => {
  const map = getMap()
  if (!map) return
  map.invalidateSize({ animate: false })
  const points = locationPoints.value
  if (points.length === 0) {
    map.setView(DEFAULT_MAP_CENTER, 12)
    return
  }
  const latLngs: LType.LatLngTuple[] = points.map(p => [p.lat as number, p.lng as number])
  fitPoints(latLngs, [30, 30], 15)
}

const initOrUpdateMap = async () => {
  const ctx = await ensureMap()
  if (!ctx) return
  const { L, map } = ctx

  if (!markersLayer) {
    markersLayer = L.layerGroup().addTo(map)
  }

  // 기존 마커 및 경로선 제거
  markersLayer.clearLayers()
  for (const line of polylineLayers) {
    map.removeLayer(line)
  }
  polylineLayers = []

  // 새 위치 포인트 렌더링
  const points = locationPoints.value
  if (points.length === 0) {
    map.setView(DEFAULT_MAP_CENTER, 12)
    return
  }

  const latLngs: LType.LatLngTuple[] = []

  points.forEach((p, idx) => {
    const lat = p.lat as number
    const lng = p.lng as number
    const pos: LType.LatLngTuple = [lat, lng]
    latLngs.push(pos)

    const isStart = idx === 0
    const isEnd = idx === points.length - 1 && points.length > 1
    const durationMins = p.duration_minutes ?? 0
    const colorInfo = getNodeColorInfo(
      t,
      isStart,
      isEnd,
      durationMins,
      p.is_activity,
      p.activity_type,
      p.distance_meters,
      currentColor.value,
      p.device_color
    )
    const color = colorInfo.color

    const nodeNum = p.activity_node_number || (idx + 1)
    // 본인 기록만 드래그로 위치 이동 (가족 기록은 고정)
    const canDrag = p.can_modify !== false
    const safeDescAttr = escapeMapHtml(colorInfo.desc)
    const customIcon = L.divIcon({
      className: 'custom-map-pin',
      html: buildLeafletNodeMarkerHtml({
        label: nodeNum,
        color,
        shape: colorInfo.shape,
        size: 22,
        draggable: canDrag,
        title: `#${nodeNum} ${safeDescAttr}`
      }),
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    })

    const time = escapeMapHtml(p.timestamp.includes('T') ? (p.timestamp.split('T')[1]?.substring(0, 5) || p.timestamp) : p.timestamp)
    const safeTitle = escapeMapHtml(p.custom_title || p.title)
    const safeDescription = p.description ? escapeMapHtml(p.description) : ''
    const marker = L.marker(pos, {
      icon: customIcon,
      draggable: canDrag
    }).bindPopup(`
      <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4;">
        <strong>#${nodeNum}. ${safeTitle}</strong><br/>
        <span style="color: #64748b;">${time}</span><br/>
        ${safeDescription ? `<span style="font-size: 11px;">${safeDescription}</span><br/>` : ''}
        ${canDrag ? `<span style="font-size: 10px; color: #6366f1; font-weight: 600;">${escapeMapHtml(t('diary.map.dragToMove'))}</span>` : ''}
      </div>
    `)

    marker.on('dragend', async () => {
      const newPos = marker.getLatLng()
      try {
        await $fetch('/api/events/update-location', {
          method: 'POST',
          body: {
            id: p.id,
            lat: newPos.lat,
            lng: newPos.lng
          }
        })
        emit('refresh')
      } catch {
        marker.setLatLng(pos)
      }
    })

    markersLayer?.addLayer(marker)
  })

  // 구성원별 경로선(Polyline) 그리기 — 각자 자기 장소끼리만 개인 색상으로 연결
  const byOwner = new Map<string, typeof points>()
  for (const p of points) {
    const key = p.user_id || 'unassigned'
    if (!byOwner.has(key)) byOwner.set(key, [])
    byOwner.get(key)!.push(p)
  }
  for (const [, ownerPts] of byOwner) {
    if (ownerPts.length < 2) continue
    const routeLineColor = ownerPts.find(p => p.device_color)?.device_color || currentColor.value.color || '#4f46e5'
    polylineLayers.push(L.polyline(ownerPts.map(p => [p.lat as number, p.lng as number] as LType.LatLngTuple), {
      color: routeLineColor,
      weight: 4,
      opacity: 0.8,
      dashArray: '6, 8'
    }).addTo(map))
  }

  // 모든 마커가 화면에 다 들어오도록 확대/축소
  fitPoints(latLngs, [30, 30], 15)
}

onMounted(() => {
  nextTick(() => {
    initOrUpdateMap()
  })
})

watch([() => props.events, currentColor, locale], () => {
  nextTick(() => {
    initOrUpdateMap()
  })
}, { deep: true })
</script>

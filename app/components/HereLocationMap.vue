<template>
  <div class="relative w-full h-full min-h-[200px] overflow-hidden rounded-xl border border-default bg-muted">
    <div ref="mapContainerRef" class="w-full h-full z-0" />
  </div>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet'
import type { HereVisitRecord } from '#shared/types/domain'

const props = defineProps<{
  lat: number
  lng: number
  radius: number
  visits: HereVisitRecord[]
  focusedVisitId?: string | null
}>()

const emit = defineEmits<{
  selectVisit: [id: string]
}>()

const { mapContainerRef, ensureMap } = useLeafletMap(16)
let overlayGroup: LType.LayerGroup | null = null

const renderLayers = async () => {
  const ready = await ensureMap()
  if (!ready) return
  const { L, map } = ready

  if (overlayGroup) {
    overlayGroup.clearLayers()
  } else {
    overlayGroup = L.layerGroup().addTo(map)
  }

  // 검색 반경 원
  const radiusCircle = L.circle([props.lat, props.lng], {
    radius: props.radius,
    color: '#16a34a',
    weight: 1.5,
    opacity: 0.7,
    fillColor: '#22c55e',
    fillOpacity: 0.1
  }).addTo(overlayGroup)

  // 과거 방문 마커 (좌표 중복 시 미세하게 겹쳐 보여도 최신이 위에 오도록 역순 추가)
  const reversed = [...props.visits].reverse()
  for (const visit of reversed) {
    const isFocused = props.focusedVisitId === visit.id
    const marker = L.circleMarker([visit.lat, visit.lng], {
      radius: isFocused ? 8 : 5.5,
      color: '#ffffff',
      weight: isFocused ? 2.5 : 1.5,
      fillColor: visit.device_color || '#16a34a',
      fillOpacity: isFocused ? 1 : 0.85
    }).addTo(overlayGroup)

    const label = `${escapeMapHtml(visit.journal_date)} · ${escapeMapHtml(visit.display_title)}`
    marker.bindTooltip(label, { direction: 'top', offset: [0, -6] })
    marker.on('click', () => {
      emit('selectVisit', visit.id)
    })
  }

  // 현재 GPS 위치 마커 (최상단)
  const currentIcon = L.divIcon({
    className: 'here-current-dot',
    html: '<span style="display:block;width:14px;height:14px;border-radius:9999px;background:#2563eb;border:2.5px solid #ffffff;box-shadow:0 0 0 4px rgba(37,99,235,0.28);"></span>',
    iconSize: [14, 14],
    iconAnchor: [7, 7]
  })
  L.marker([props.lat, props.lng], { icon: currentIcon, zIndexOffset: 1000 }).addTo(overlayGroup)

  // 검색 반경이 화면에 보기 좋게 들어오도록 맞춤
  map.invalidateSize({ animate: false })
  const bounds = radiusCircle.getBounds()
  map.fitBounds(bounds, { padding: [20, 20], maxZoom: 17 })
}

onMounted(() => {
  renderLayers()
})

watch(
  () => [props.lat, props.lng, props.radius, props.visits, props.focusedVisitId],
  () => {
    renderLayers()
  }
)
</script>

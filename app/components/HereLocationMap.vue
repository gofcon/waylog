<template>
  <div class="relative w-full h-full min-h-[200px] overflow-hidden rounded-xl border border-default bg-muted">
    <div ref="mapContainerRef" class="w-full h-full z-0" />
    <div
      v-if="isMoving"
      class="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-[400] rounded-full bg-default/90 border border-default px-2.5 py-1 text-[11px] font-medium text-highlighted shadow-sm backdrop-blur-xs"
    >
      {{ $t('here.mapMovingHint') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet'
import type { HereVisitRecord } from '#shared/types/domain'
import { distanceMeters } from '#shared/utils/geo'

const props = defineProps<{
  lat: number
  lng: number
  radius: number
  visits: HereVisitRecord[]
  focusedVisitId?: string | null
  /** GPS 갱신·반경 변경 등 외부 기준 위치가 바뀔 때 증가 → 지도 뷰를 새 반경에 맞춤 */
  fitTrigger?: number
}>()

const emit = defineEmits<{
  selectVisit: [id: string]
  moveLocation: [coords: { lat: number, lng: number }]
}>()

const MOVE_DEBOUNCE_MS = 700

const { mapContainerRef, ensureMap, getMap } = useLeafletMap(16, {
  routes: () => [[[props.lat, props.lng]]]
})
const isMoving = ref(false)

let visitsGroup: LType.LayerGroup | null = null
let radiusCircle: LType.Circle | null = null
let centerMarker: LType.Marker | null = null
let eventsBound = false
let suppressMoveEvents = false
let moveTimer: ReturnType<typeof setTimeout> | null = null

const clearMoveTimer = () => {
  if (moveTimer) {
    clearTimeout(moveTimer)
    moveTimer = null
  }
}

const syncCenterOverlay = (lat: number, lng: number) => {
  radiusCircle?.setLatLng([lat, lng])
  centerMarker?.setLatLng([lat, lng])
}

const scheduleEmitLocation = (lat: number, lng: number) => {
  clearMoveTimer()
  // 기존 기준 위치와 거의 같으면(2m 미만) 재조회 생략
  if (distanceMeters(lat, lng, props.lat, props.lng) < 2) {
    isMoving.value = false
    return
  }
  isMoving.value = true
  moveTimer = setTimeout(() => {
    isMoving.value = false
    moveTimer = null
    emit('moveLocation', { lat, lng })
  }, MOVE_DEBOUNCE_MS)
}

const fitToRadius = (map: LType.Map) => {
  if (!radiusCircle) return
  suppressMoveEvents = true
  map.invalidateSize({ animate: false })
  map.fitBounds(radiusCircle.getBounds(), { padding: [20, 20], maxZoom: 17, animate: false })
  // fitBounds 직후 동기/비동기 moveend 무시
  requestAnimationFrame(() => {
    suppressMoveEvents = false
  })
}

const initAndRender = async (shouldFit: boolean) => {
  const ready = await ensureMap()
  if (!ready) return
  const { L, map } = ready

  if (!radiusCircle) {
    radiusCircle = L.circle([props.lat, props.lng], {
      radius: props.radius,
      color: '#16a34a',
      weight: 1.5,
      opacity: 0.7,
      fillColor: '#22c55e',
      fillOpacity: 0.1,
      interactive: false
    }).addTo(map)
  } else {
    radiusCircle.setLatLng([props.lat, props.lng])
    radiusCircle.setRadius(props.radius)
  }

  if (!centerMarker) {
    const currentIcon = L.divIcon({
      className: 'here-current-dot',
      html: '<span style="display:block;width:14px;height:14px;border-radius:9999px;background:#2563eb;border:2.5px solid #ffffff;box-shadow:0 0 0 4px rgba(37,99,235,0.28);"></span>',
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    })
    centerMarker = L.marker([props.lat, props.lng], {
      icon: currentIcon,
      zIndexOffset: 1000,
      interactive: false
    }).addTo(map)
  } else {
    centerMarker.setLatLng([props.lat, props.lng])
  }

  if (!visitsGroup) {
    visitsGroup = L.layerGroup().addTo(map)
  } else {
    visitsGroup.clearLayers()
  }

  // 과거 방문 마커 (최신 방문이 위에 오도록 역순 추가)
  const reversed = [...props.visits].reverse()
  for (const visit of reversed) {
    const isFocused = props.focusedVisitId === visit.id
    const marker = L.circleMarker([visit.lat, visit.lng], {
      radius: isFocused ? 8 : 5.5,
      color: '#ffffff',
      weight: isFocused ? 2.5 : 1.5,
      fillColor: visit.device_color || '#16a34a',
      fillOpacity: isFocused ? 1 : 0.85
    }).addTo(visitsGroup)

    const label = `${escapeMapHtml(visit.journal_date)} · ${escapeMapHtml(visit.display_title)}`
    marker.bindTooltip(label, { direction: 'top', offset: [0, -6] })
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e)
      emit('selectVisit', visit.id)
    })
  }

  if (!eventsBound) {
    eventsBound = true

    // 지도 이동 중에는 반경 원과 중심 마커가 지도 중앙을 실시간 추적
    map.on('move', () => {
      if (suppressMoveEvents) return
      const c = map.getCenter()
      syncCenterOverlay(c.lat, c.lng)
      clearMoveTimer()
      isMoving.value = true
    })

    // 이동이 멈추면 잠시(700ms) 기다린 뒤 새 중심 좌표로 조회
    map.on('moveend', () => {
      if (suppressMoveEvents) return
      const c = map.getCenter()
      syncCenterOverlay(c.lat, c.lng)
      scheduleEmitLocation(c.lat, c.lng)
    })

    // 지도 클릭 시 해당 지점으로 중심 이동 (moveend → 디바운스 후 자동 조회)
    map.on('click', (e) => {
      const { lat, lng } = e.latlng
      syncCenterOverlay(lat, lng)
      map.panTo([lat, lng], { animate: true, duration: 0.25 })
    })
  }

  if (shouldFit) {
    clearMoveTimer()
    isMoving.value = false
    fitToRadius(map)
  }
}

onMounted(() => {
  initAndRender(true)
})

onBeforeUnmount(() => {
  clearMoveTimer()
})

// 방문 목록·포커스만 바뀔 때는 현재 지도 시점을 유지하고 마커만 갱신
watch(
  () => [props.visits, props.focusedVisitId],
  () => {
    initAndRender(false)
  }
)

// 반경이나 GPS 재설정 트리거가 바뀔 때는 새 반경에 맞춰 지도 뷰를 조정
watch(
  () => [props.radius, props.fitTrigger],
  () => {
    initAndRender(true)
  }
)

// 좌표가 외부에서 크게 바뀐 경우(예: GPS 재감지) 지도 중심 동기화
watch(
  () => [props.lat, props.lng],
  () => {
    const map = getMap()
    if (!map) return
    const c = map.getCenter()
    if (distanceMeters(c.lat, c.lng, props.lat, props.lng) > 5) {
      initAndRender(true)
    } else {
      syncCenterOverlay(props.lat, props.lng)
    }
  }
)
</script>

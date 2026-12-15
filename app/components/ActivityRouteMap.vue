<template>
  <div class="flex flex-col h-full overflow-hidden px-3">
    <!-- 맵 헤더 툴바 -->
    <div
      class="shrink-0 py-2.5 border-b border-default flex flex-wrap items-center justify-between gap-2"
    >
      <div class="flex items-center gap-2 min-w-0">
        <GIconText
          as="h3"
          icon="i-lucide-map"
          icon-class="text-primary-600 dark:text-primary-400"
          class="font-bold text-sm text-highlighted"
        >
          {{ $t('activity.routeMap.title') }}
        </GIconText>
        <span
          v-if="displayedPoints.length > 0"
          class="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 shrink-0 tabular-nums"
        >
          {{ $t('activity.routeMap.placeCount', { count: displayedPoints.length }) }}
        </span>
      </div>

      <!-- 우측 정보 · 일자 선택 · 경로 맞춤 -->
      <div class="flex items-center gap-2 shrink-0">
        <span
          v-if="displayedDistanceKm > 0"
          class="text-xs font-medium text-muted hidden lg:inline-block"
        >
          {{ selectedMapDate === 'all' ? $t('activity.routeMap.totalDistance') : $t('activity.routeMap.dayDistance') }}:
          <strong class="text-gof-700 dark:text-gof-300">{{ displayedDistanceKm.toFixed(1) }} km</strong>
        </span>

        <USelect
          v-if="availableDateList.length > 0 || selectedMapDate !== 'all'"
          :model-value="selectedMapDate || 'all'"
          :items="dateSelectItems"
          size="xs"
          :aria-label="$t('activity.routeMap.dateSelectAria')"
          :ui="{ content: 'min-w-(--reka-select-trigger-width) w-auto z-50' }"
          class="h-7 min-w-[120px]"
          @update:model-value="val => selectMapDate(String(val || 'all'))"
        />

        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          class="h-7"
          icon="i-lucide-maximize-2"
          :disabled="displayedPoints.length === 0"
          :title="$t('activity.routeMap.fitRouteTooltip')"
          @click="fitRouteBounds"
        >
          {{ $t('activity.routeMap.fitRoute') }}
        </UButton>
      </div>
    </div>

    <!-- Leaflet 지도 컨테이너 -->
    <div class="relative flex-1 min-h-0 w-full z-0">
      <div ref="mapContainerRef" class="w-full h-full" />

      <!-- 좌표 없음 안내 오버레이 -->
      <div
        v-if="displayedPoints.length === 0"
        class="absolute inset-0 bg-muted/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center z-10"
      >
        <div
          class="w-12 h-12 rounded-2xl bg-elevated text-muted flex items-center justify-center mb-3"
        >
          <UIcon name="i-lucide-map-pin-off" class="text-2xl" />
        </div>
        <p class="font-bold text-sm text-default">
          {{ $t('activity.routeMap.emptyTitle') }}
        </p>
        <p class="text-xs text-muted mt-1 max-w-sm">
          {{ $t('activity.routeMap.emptyDesc') }}
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet'
import dayjs from 'dayjs'
import type { RefinedTimelineEvent } from '#shared/types/domain'
import { getNodeColorInfo, type NodeColorInfo } from '~/utils/nodeColor'
import {
  calcDistanceKm,
  escapeMapHtml,
  useLeafletMap
} from '~/composables/useLeafletMap'

const { t, locale } = useI18n()
const { currentColor } = useActivityTheme()
const notify = useNotify()
const { mapContainerRef, ensureMap, getMap, fitPoints } = useLeafletMap(12)

interface RoutePoint extends RefinedTimelineEvent {
  lat: number
  lng: number
}

const props = defineProps<{
  items: RefinedTimelineEvent[]
  selectedId?: string | null
  selectedDate?: string
  allDates?: string[]
}>()

const emit = defineEmits<{
  'select': [itemId: string]
  'update:selectedDate': [date: string]
  'changeDate': [date: string]
  'locationUpdated': [event: RefinedTimelineEvent]
}>()

let markersLayer: LType.LayerGroup | null = null
let polylinesLayerGroup: LType.LayerGroup | null = null
const markerMap = new Map<string, LType.Marker>()
const polylineMap = new Map<string, LType.Polyline>()
let isUpdatingFromDrag = false
let lastFittedSignature = ''

// 선택된 지도 일자 ('all' 또는 특정 'YYYY-MM-DD')
const selectedMapDate = ref<string>(props.selectedDate || 'all')

// 1. 유효한 좌표를 가진 항목 필터링
const validPoints = computed<RoutePoint[]>(() => {
  if (!props.items || !Array.isArray(props.items)) return []

  return props.items
    .filter((item) => {
      const lat = typeof item.lat === 'number' ? item.lat : Number(item.lat)
      const lng = typeof item.lng === 'number' ? item.lng : Number(item.lng)
      return !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0
    })
    .map(item => ({
      ...item,
      lat: typeof item.lat === 'number' ? item.lat : Number(item.lat),
      lng: typeof item.lng === 'number' ? item.lng : Number(item.lng)
    }))
})

// 2. 일 단위(YYYY-MM-DD)로 장소 그룹화 및 일자 내 시간순(오름차순) 정렬
const pointsByDate = computed(() => {
  const groups = new Map<string, RoutePoint[]>()

  for (const p of validPoints.value) {
    const dateKey
      = p.journal_date || (p.timestamp ? p.timestamp.split('T')[0] : 'unknown')
    if (!groups.has(dateKey)) {
      groups.set(dateKey, [])
    }
    groups.get(dateKey)!.push(p)
  }

  // 각 일자 내에서는 시간순(과거->최신)으로 정렬하여 정확한 하루 이동 경로 형성
  for (const [_, list] of groups.entries()) {
    list.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    )
  }

  return groups
})

// 존재하는 모든 일자 목록 (서버 allDates와 현재 points의 합집합, 최신순 정렬)
const availableDateList = computed(() => {
  const set = new Set<string>()
  if (props.allDates && Array.isArray(props.allDates)) {
    props.allDates.forEach((d) => {
      if (d) set.add(d)
    })
  }
  for (const d of pointsByDate.value.keys()) {
    if (d && d !== 'unknown') set.add(d)
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a))
})

// 현재 지도에 표시할 포인트 목록
const displayedPoints = computed<RoutePoint[]>(() => {
  if (selectedMapDate.value === 'all') {
    const list: RoutePoint[] = []
    for (const d of availableDateList.value) {
      list.push(...(pointsByDate.value.get(d) || []))
    }
    return list
  }
  return pointsByDate.value.get(selectedMapDate.value) || []
})

const formatDateLabel = (dateStr: string) => {
  if (!dateStr || dateStr === 'unknown') return t('activity.routeMap.dateUnknown')
  const parts = dateStr.split('-')
  if (parts.length === 3) {
    return t('activity.routeMap.monthDay', {
      month: parseInt(parts[1]),
      day: parseInt(parts[2])
    })
  }
  return dateStr
}

const dateSelectItems = computed(() => {
  const options: { label: string, value: string }[] = [
    {
      label: t('activity.routeMap.allDates', { count: availableDateList.value.length }),
      value: 'all'
    }
  ]

  if (
    selectedMapDate.value
    && selectedMapDate.value !== 'all'
    && !availableDateList.value.includes(selectedMapDate.value)
  ) {
    options.push({
      label: `${formatDateLabel(selectedMapDate.value)} ${t('activity.routeMap.pointCountParen', { count: 0 })}`,
      value: selectedMapDate.value
    })
  }

  for (const d of availableDateList.value) {
    const pointSuffix = pointsByDate.value.has(d)
      ? ` ${t('activity.routeMap.pointCountParen', { count: pointsByDate.value.get(d)?.length })}`
      : ''
    options.push({
      label: `${formatDateLabel(d)}${pointSuffix}`,
      value: d
    })
  }

  return options
})

// 현재 표시 중인 경로들의 이동거리(km) 계산
const displayedDistanceKm = computed(() => {
  const targetDates
    = selectedMapDate.value === 'all'
      ? availableDateList.value
      : [selectedMapDate.value]

  let total = 0
  for (const d of targetDates) {
    const pts = pointsByDate.value.get(d) || []
    if (pts.length < 2) continue
    for (let i = 0; i < pts.length - 1; i++) {
      total += calcDistanceKm(
        pts[i].lat,
        pts[i].lng,
        pts[i + 1].lat,
        pts[i + 1].lng
      )
    }
  }
  return total
})

// 날짜 chip 선택 시 사이드바 및 상단 날짜와 연동
const selectMapDate = (dateKey: string) => {
  selectedMapDate.value = dateKey
  const targetDate = dateKey === 'all' ? '' : dateKey
  emit('update:selectedDate', targetDate)
  emit('changeDate', targetDate)
  initOrUpdateMap(true)
}

// 마커 팝업 HTML 생성 함수
const getPopupHtml = (
  p: RoutePoint,
  idx: number,
  dateKey: string,
  colorInfo: NodeColorInfo,
  markerBgColor: string
) => {
  const time = escapeMapHtml(
    p.timestamp.includes('T')
      ? p.timestamp.split('T')[1].substring(0, 5)
      : dayjs(p.timestamp).format('HH:mm')
  )

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 12px; min-width: 220px; line-height: 1.4;">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
        <span style="background: ${markerBgColor}; color: white; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 9999px;">
          ${escapeMapHtml(dateKey)} #${idx + 1} · ${escapeMapHtml(colorInfo.badgeText)}
        </span>
        <span style="font-size: 11px; color: #64748b; font-family: monospace; font-weight: 600;">${time}</span>
      </div>
      <div style="font-weight: 700; font-size: 13px; color: #0f172a; margin-bottom: 4px;">
        ${escapeMapHtml(p.custom_title || p.title)}
        ${p.custom_title && p.custom_title !== p.title ? `<div style="font-size: 10px; font-weight: 500; color: #94a3b8; margin-top: 1px;">${escapeMapHtml(t('activity.routeMap.popupOriginal', { title: p.title }))}</div>` : ''}
      </div>
      ${p.description ? `<div style="font-size: 11px; color: #475569; margin-bottom: 6px; word-break: break-all;">${escapeMapHtml(p.description)}</div>` : ''}
      <div style="font-size: 11px; color: #475569; margin-bottom: 6px; background: #f8fafc; padding: 4px 8px; border-radius: 6px; border: 1px solid #e2e8f0;">
        ${colorInfo.isActivity ? '🚗' : '⏱️'} <strong>${escapeMapHtml(colorInfo.desc)}</strong>
      </div>
      <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px solid #f1f5f9; padding-top: 6px; margin-top: 4px;">
        <span style="font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 4px; ${
          p.isIncludedInJournal
            ? 'background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0;'
            : 'background: #f1f5f9; color: #64748b; border: 1px solid #e2e8f0;'
        }">
          ${escapeMapHtml(p.isIncludedInJournal ? t('activity.routeMap.popupReflected') : t('activity.routeMap.popupUnreflected'))}
        </span>
        <span style="font-size: 10px; color: #6366f1; font-weight: 600; display: inline-flex; align-items: center; gap: 2px;" title="${escapeMapHtml(t('activity.routeMap.popupDragTooltip'))}">
          ${escapeMapHtml(t('activity.routeMap.popupDragLabel'))}
        </span>
      </div>
    </div>
  `
}

// 특정 일자의 경로선(Polyline) 실시간 갱신
const updatePolylineForDate = (dateKey: string) => {
  const pts = pointsByDate.value.get(dateKey) || []
  if (pts.length > 1 && polylineMap.has(dateKey)) {
    const latLngs = pts.map(pt => [pt.lat, pt.lng] as LType.LatLngTuple)
    polylineMap.get(dateKey)?.setLatLngs(latLngs)
  }
}

const initOrUpdateMap = async (shouldFit = true) => {
  const ctx = await ensureMap()
  if (!ctx) return
  const { L, map } = ctx

  if (!markersLayer) {
    markersLayer = L.layerGroup().addTo(map)
  }
  if (!polylinesLayerGroup) {
    polylinesLayerGroup = L.layerGroup().addTo(map)
  }

  // 2. 기존 마커 및 경로선 정리
  markersLayer.clearLayers()
  polylinesLayerGroup.clearLayers()
  markerMap.clear()
  polylineMap.clear()

  // 3. 렌더링 대상 일자 목록 결정
  const targetDates
    = selectedMapDate.value === 'all'
      ? availableDateList.value
      : [selectedMapDate.value]

  targetDates.forEach((dateKey) => {
    const pts = pointsByDate.value.get(dateKey) || []
    if (pts.length === 0) return

    const dayLatLngs: LType.LatLngTuple[] = []

    pts.forEach((p, idx) => {
      const lat = p.lat as number
      const lng = p.lng as number
      const pos: LType.LatLngTuple = [lat, lng]
      dayLatLngs.push(pos)

      const isStart = idx === 0
      const isEnd = idx === pts.length - 1 && pts.length > 1
      const isSelected = props.selectedId === p.id

      // 머문 시간(체류 시간) 또는 이동 시간
      const durationMins = p.duration_minutes ?? 0

      // 색상 결정: 시작/끝 노드는 빨간색, 이동 구간은 사용자 설정 색상, 경유지는 머문 시간에 비례하는 남색 그라데이션
      const colorInfo = getNodeColorInfo(
        isStart,
        isEnd,
        durationMins,
        p.is_activity,
        p.activity_type,
        p.distance_meters,
        currentColor.value
      )
      const markerBgColor = colorInfo.color

      const borderStyle = isSelected ? '4px solid #f59e0b' : '2px solid white'
      const scaleStyle = isSelected
        ? 'transform: scale(1.3); z-index: 1000;'
        : ''

      const iconHtml = `
        <div style="
          background-color: ${markerBgColor};
          width: 24px;
          height: 24px;
          border-radius: 50%;
          border: ${borderStyle};
          box-shadow: 0 3px 6px rgba(0,0,0,0.35);
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          font-size: 11px;
          font-weight: 800;
          cursor: grab;
          user-select: none;
          transition: transform 0.2s ease, box-shadow 0.2s ease;
          ${scaleStyle}
        " title="${escapeMapHtml(t('activity.routeMap.markerTitle', { index: idx + 1, label: colorInfo.label }))}">
          ${idx + 1}
        </div>
      `

      const customIcon = L.divIcon({
        className: 'activity-route-pin',
        html: iconHtml,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      })

      const popupContent = getPopupHtml(
        p,
        idx,
        dateKey,
        colorInfo,
        markerBgColor
      )

      // 드래그 가능한 마커 생성 (draggable: true)
      const marker = L.marker(pos, {
        icon: customIcon,
        draggable: true
      }).bindPopup(popupContent)

      marker.on('click', () => {
        emit('select', p.id)
      })

      // 마커 드래그 시작 시 팝업 닫기
      marker.on('dragstart', () => {
        marker.closePopup()
      })

      // 마커 드래그 종료 시: 새 좌표 획득, 역지오코딩 및 DB 갱신 API 호출
      marker.on('dragend', async () => {
        const newLatLng = marker.getLatLng()
        const prevLat = lat
        const prevLng = lng

        // 드래그 중 임시 안내 팝업 표출
        marker
          .setPopupContent(
            `
          <div style="font-family: sans-serif; font-size: 12px; padding: 6px 4px; text-align: center;">
            <div style="font-weight: 700; color: #4f46e5; margin-bottom: 2px;">${escapeMapHtml(t('activity.routeMap.dragUpdatingTitle'))}</div>
            <div style="font-size: 11px; color: #64748b;">${escapeMapHtml(t('activity.routeMap.dragUpdatingDesc', { lat: newLatLng.lat.toFixed(4), lng: newLatLng.lng.toFixed(4) }))}</div>
          </div>
        `
          )
          .openPopup()

        try {
          isUpdatingFromDrag = true
          const res = await $fetch<{
            success: boolean
            event: {
              id: string
              lat: number
              lng: number
              title: string
              description: string
            }
            message: string
          }>('/api/events/update-location', {
            method: 'POST',
            body: {
              id: p.id,
              lat: newLatLng.lat,
              lng: newLatLng.lng
            }
          })

          if (res?.success && res.event) {
            // 로컬 포인트 속성 즉시 갱신
            p.lat = res.event.lat
            p.lng = res.event.lng
            p.title = res.event.title
            p.description = res.event.description

            // 팝업 내용 갱신
            const updatedPopupHtml = getPopupHtml(
              p,
              idx,
              dateKey,
              colorInfo,
              markerBgColor
            )
            marker.setPopupContent(updatedPopupHtml).openPopup()

            // 해당 일자의 Polyline 경로선 실시간 갱신
            updatePolylineForDate(dateKey)

            // 상위 컴포넌트로 변경 사실 전달
            emit('locationUpdated', res.event)
          }
        } catch (err: unknown) {
          console.error('노드 위치 변경 실패:', err)
          marker.setLatLng([prevLat, prevLng])
          marker
            .setPopupContent(
              getPopupHtml(p, idx, dateKey, colorInfo, markerBgColor)
            )
            .openPopup()
          notify.error(
            t('activity.routeMap.locationUpdateFailTitle'),
            toErrorMessage(err, t('activity.routeMap.locationUpdateFailFallback'))
          )
        } finally {
          setTimeout(() => {
            isUpdatingFromDrag = false
          }, 600)
        }
      })

      markerMap.set(p.id, marker)

      if (markersLayer) {
        markersLayer.addLayer(marker)
      }
    })

    // 해당 일자의 이동 경로선(Polyline)
    if (dayLatLngs.length > 1 && polylinesLayerGroup) {
      const polyline = L.polyline(dayLatLngs, {
        color: '#4f46e5',
        weight: 3.5,
        opacity: 0.8,
        dashArray: '6, 6',
        lineCap: 'round',
        lineJoin: 'round'
      })
      polylinesLayerGroup.addLayer(polyline)
      polylineMap.set(dateKey, polyline)
    }
  })

  // 4. 지도 영역 맞춤 (지정된 경우에만)
  if (shouldFit) {
    fitRouteBounds()
  }
}

const getDisplayedRouteSignature = (): string => {
  if (displayedPoints.value.length === 0) return ''
  return `${selectedMapDate.value}|${displayedPoints.value
    .map(p => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
    .join(';')}`
}

const fitRouteBounds = () => {
  if (displayedPoints.value.length === 0) return
  const latLngs = displayedPoints.value.map(
    p => [p.lat, p.lng] as LType.LatLngTuple
  )
  fitPoints(latLngs, [45, 45], 16)
  lastFittedSignature = getDisplayedRouteSignature()
}

// 상위 컴포넌트(activity.vue)에서 날짜 변경 시 지도 선택 일자 동기화
watch(
  () => props.selectedDate,
  (newDate) => {
    const target = !newDate || newDate === '' ? 'all' : newDate
    if (selectedMapDate.value !== target) {
      selectedMapDate.value = target
      nextTick(() => {
        initOrUpdateMap(true)
      })
    }
  }
)

// 선택된 항목 변경 감지 시 마커 포커스
watch(
  () => props.selectedId,
  (newId) => {
    const map = getMap()
    if (!newId || !map) return

    const targetItem = validPoints.value.find(p => p.id === newId)
    if (targetItem) {
      const itemDate
        = targetItem.journal_date
          || (targetItem.timestamp ? targetItem.timestamp.split('T')[0] : '')
      if (
        selectedMapDate.value !== 'all'
        && selectedMapDate.value !== itemDate
      ) {
        selectedMapDate.value = itemDate
        emit('update:selectedDate', itemDate)
        initOrUpdateMap(true)
      }
    }

    nextTick(() => {
      const marker = markerMap.get(newId)
      const activeMap = getMap()
      if (marker && activeMap) {
        activeMap.flyTo(marker.getLatLng(), Math.max(activeMap.getZoom(), 15), {
          duration: 0.5
        })
        marker.openPopup()
      }
    })
  }
)

watch(
  () => props.items,
  () => {
    if (isUpdatingFromDrag) return
    nextTick(() => {
      const nextSignature = getDisplayedRouteSignature()
      const shouldAutoFit = Boolean(nextSignature) && nextSignature !== lastFittedSignature
      initOrUpdateMap(shouldAutoFit)
    })
  },
  { deep: true }
)

watch([currentColor, locale], () => {
  nextTick(() => {
    initOrUpdateMap(false)
  })
})

onMounted(() => {
  nextTick(() => {
    initOrUpdateMap(true)
    setTimeout(() => {
      const map = getMap()
      if (!map) return
      map.invalidateSize({ animate: false })
      if (displayedPoints.value.length > 0 && !lastFittedSignature) {
        fitRouteBounds()
      }
    }, 300)
  })
})
</script>

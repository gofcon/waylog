<template>
  <section class="flex flex-col gap-2 pb-4 border-b border-zinc-200 dark:border-zinc-800">
    <div class="shrink-0 flex items-center justify-between gap-2">
      <IconText
        as="h3"
        icon="i-lucide-map"
        icon-class="text-primary-500"
        class="font-bold text-sm"
      >
        오늘의 동선 & 장소
      </IconText>
      <div class="flex items-center gap-1.5 shrink-0">
        <span class="text-xs text-zinc-500 dark:text-zinc-400">
          {{ locationPoints.length }}곳
        </span>
        <UButton
          v-if="locationPoints.length > 0"
          size="xs"
          color="neutral"
          variant="subtle"
          icon="i-lucide-maximize-2"
          title="모든 이동 경로가 한눈에 보이도록 지도 맞추기"
          @click="fitRouteBounds"
        >
          경로 맞춤
        </UButton>
      </div>
    </div>

    <!-- 지도 컨테이너 (남은 세로 공간 자동 확장, 최소 300px/340px 보장) -->
    <div class="relative flex-1 min-h-[300px] lg:min-h-[340px] w-full rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 z-0">
      <div ref="mapContainerRef" class="w-full h-full"></div>

      <!-- 위치 기록 없음 오버레이 -->
      <div
        v-if="locationPoints.length === 0"
        class="absolute inset-0 bg-zinc-900/10 dark:bg-zinc-950/40 backdrop-blur-[1px] flex flex-col items-center justify-center text-xs text-zinc-500 pointer-events-none p-4 text-center"
      >
        <UIcon name="i-lucide-map-pin-off" class="text-xl mb-1 text-zinc-500 dark:text-zinc-400" />
        <p>오늘 기록된 위치 좌표가 없습니다.</p>
        <p class="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">Google Timeline JSON을 업로드하거나 장소 이벤트를 추가해보세요.</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet';
import type { TimelineEvent } from '#shared/types/domain';
import { getNodeColorInfo } from '~/utils/nodeColor';
import { DEFAULT_MAP_CENTER, escapeMapHtml, useLeafletMap } from '~/composables/useLeafletMap';

const { currentColor } = useActivityTheme();
const { mapContainerRef, ensureMap, getMap, fitPoints } = useLeafletMap(13);

const props = defineProps<{
  events: TimelineEvent[];
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
}>();

let markersLayer: LType.LayerGroup | null = null;
let polylineLayer: LType.Polyline | null = null;

const locationPoints = computed(() => {
  return props.events
    .filter(e => typeof e.lat === 'number' && typeof e.lng === 'number' && !isNaN(e.lat) && !isNaN(e.lng))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
});

const fitRouteBounds = () => {
  const map = getMap();
  if (!map) return;
  map.invalidateSize({ animate: false });
  const points = locationPoints.value;
  if (points.length === 0) {
    map.setView(DEFAULT_MAP_CENTER, 12);
    return;
  }
  const latLngs: LType.LatLngTuple[] = points.map(p => [p.lat as number, p.lng as number]);
  fitPoints(latLngs, [30, 30], 15);
};

const initOrUpdateMap = async () => {
  const ctx = await ensureMap();
  if (!ctx) return;
  const { L, map } = ctx;

  if (!markersLayer) {
    markersLayer = L.layerGroup().addTo(map);
  }

  // 기존 마커 및 경로선 제거
  markersLayer.clearLayers();
  if (polylineLayer) {
    map.removeLayer(polylineLayer);
    polylineLayer = null;
  }

  // 새 위치 포인트 렌더링
  const points = locationPoints.value;
  if (points.length === 0) {
    map.setView(DEFAULT_MAP_CENTER, 12);
    return;
  }

  const latLngs: LType.LatLngTuple[] = [];

  points.forEach((p, idx) => {
    const lat = p.lat as number;
    const lng = p.lng as number;
    const pos: LType.LatLngTuple = [lat, lng];
    latLngs.push(pos);

    const isStart = idx === 0;
    const isEnd = idx === points.length - 1 && points.length > 1;
    const durationMins = p.duration_minutes ?? 0;
    const colorInfo = getNodeColorInfo(
      isStart,
      isEnd,
      durationMins,
      p.is_activity,
      p.activity_type,
      p.distance_meters,
      currentColor.value
    );
    const color = colorInfo.color;

    const nodeNum = p.activity_node_number || (idx + 1);
    const safeDescAttr = escapeMapHtml(colorInfo.desc);
    const customIcon = L.divIcon({
      className: 'custom-map-pin',
      html: `<div style="background-color: ${color}; width: 20px; height: 20px; border-radius: 50%; border: 2.5px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; color: white; font-size: 10px; font-weight: bold;" title="#${nodeNum} ${safeDescAttr}">${nodeNum}</div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    });

    const time = escapeMapHtml(p.timestamp.includes('T') ? (p.timestamp.split('T')[1]?.substring(0, 5) || p.timestamp) : p.timestamp);
    const safeTitle = escapeMapHtml(p.custom_title || p.title);
    const safeDescription = p.description ? escapeMapHtml(p.description) : '';
    const marker = L.marker(pos, {
      icon: customIcon,
      draggable: true
    }).bindPopup(`
      <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4;">
        <strong>#${nodeNum}. ${safeTitle}</strong><br/>
        <span style="color: #64748b;">${time}</span><br/>
        ${safeDescription ? `<span style="font-size: 11px;">${safeDescription}</span><br/>` : ''}
        <span style="font-size: 10px; color: #6366f1; font-weight: 600;">✋ 드래그로 위치 변경</span>
      </div>
    `);

    marker.on('dragend', async () => {
      const newPos = marker.getLatLng();
      try {
        await $fetch('/api/events/update-location', {
          method: 'POST',
          body: {
            id: p.id,
            lat: newPos.lat,
            lng: newPos.lng
          }
        });
        emit('refresh');
      } catch {
        marker.setLatLng(pos);
      }
    });

    markersLayer?.addLayer(marker);
  });

  // 경로선(Polyline) 그리기
  if (latLngs.length > 1) {
    polylineLayer = L.polyline(latLngs, {
      color: '#4f46e5',
      weight: 4,
      opacity: 0.8,
      dashArray: '6, 8'
    }).addTo(map);
  }

  // 모든 마커가 화면에 다 들어오도록 확대/축소
  fitPoints(latLngs, [30, 30], 15);
};

onMounted(() => {
  nextTick(() => {
    initOrUpdateMap();
  });
});

watch(() => props.events, () => {
  nextTick(() => {
    initOrUpdateMap();
  });
}, { deep: true });
</script>

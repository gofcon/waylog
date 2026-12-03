<template>
  <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col">
    <div class="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
      <div class="flex items-center gap-1.5">
        <UIcon name="i-lucide-map" class="text-emerald-500 text-base" />
        <h3 class="font-bold text-sm">오늘의 동선 & 장소</h3>
      </div>
      <span class="text-xs text-slate-400">
        {{ locationPoints.length }}개 위치 기록됨
      </span>
    </div>

    <!-- 지도 컨테이너 -->
    <div class="relative w-full h-[220px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 z-0">
      <div ref="mapContainerRef" class="w-full h-full"></div>

      <!-- 위치 기록 없음 오버레이 -->
      <div
        v-if="locationPoints.length === 0"
        class="absolute inset-0 bg-slate-900/10 dark:bg-slate-950/40 backdrop-blur-[1px] flex flex-col items-center justify-center text-xs text-slate-500 pointer-events-none p-4 text-center"
      >
        <UIcon name="i-lucide-map-pin-off" class="text-xl mb-1 text-slate-400" />
        <p>오늘 기록된 위치 좌표가 없습니다.</p>
        <p class="text-[10px] text-slate-400 mt-0.5">Google Timeline JSON을 업로드하거나 장소 이벤트를 추가해보세요.</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet';
import { getNodeColorInfo } from '~/utils/nodeColor';

const { currentColor } = useActivityTheme();

const props = defineProps<{
  events: any[];
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
}>();

const mapContainerRef = ref<HTMLDivElement | null>(null);
let leafletMap: LType.Map | null = null;
let markersLayer: LType.LayerGroup | null = null;
let polylineLayer: LType.Polyline | null = null;

const escapeHtml = (str?: string | null): string => {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

const locationPoints = computed(() => {
  return props.events
    .filter(e => typeof e.lat === 'number' && typeof e.lng === 'number' && !isNaN(e.lat) && !isNaN(e.lng))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
});

const initOrUpdateMap = async () => {
  if (typeof window === 'undefined' || !mapContainerRef.value) return;

  const L = (await import('leaflet')).default;

  // 1. 지도 인스턴스 초기화 (1회)
  if (!leafletMap) {
    leafletMap = L.map(mapContainerRef.value, {
      zoomControl: true,
      attributionControl: false
    }).setView([37.5665, 126.9780], 13); // 기본 서울 시청

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(leafletMap);

    markersLayer = L.layerGroup().addTo(leafletMap);
  }

  // 2. 기존 마커 및 경로선 제거
  if (markersLayer) {
    markersLayer.clearLayers();
  }
  if (polylineLayer && leafletMap) {
    leafletMap.removeLayer(polylineLayer);
    polylineLayer = null;
  }

  // 3. 새 위치 포인트 렌더링
  const points = locationPoints.value;
  if (points.length === 0) {
    leafletMap.setView([37.5665, 126.9780], 12);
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
    const safeDescAttr = escapeHtml(colorInfo.desc);
    const customIcon = L.divIcon({
      className: 'custom-map-pin',
      html: `<div style="background-color: ${color}; width: 20px; height: 20px; border-radius: 50%; border: 2.5px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; color: white; font-size: 10px; font-weight: bold;" title="#${nodeNum} ${safeDescAttr}">${nodeNum}</div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    });

    const time = escapeHtml(p.timestamp.includes('T') ? p.timestamp.split('T')[1].substring(0, 5) : p.timestamp);
    const safeTitle = escapeHtml(p.custom_title || p.title);
    const safeDescription = p.description ? escapeHtml(p.description) : '';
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
      } catch (err) {
        marker.setLatLng(pos);
      }
    });

    if (markersLayer) {
      markersLayer.addLayer(marker);
    }
  });

  // 4. 경로선(Polyline) 그리기
  if (latLngs.length > 1 && leafletMap) {
    polylineLayer = L.polyline(latLngs, {
      color: '#4f46e5',
      weight: 4,
      opacity: 0.8,
      dashArray: '6, 8'
    }).addTo(leafletMap);
  }

  // 5. 모든 마커가 화면에 다 들어오도록 확대/축소
  if (latLngs.length > 0 && leafletMap) {
    const bounds = L.latLngBounds(latLngs);
    leafletMap.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 });
  }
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

onBeforeUnmount(() => {
  if (leafletMap) {
    leafletMap.remove();
    leafletMap = null;
  }
});
</script>

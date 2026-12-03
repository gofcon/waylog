<template>
  <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm flex flex-col h-full overflow-hidden">
    <!-- 맵 헤더 툴바 -->
    <div class="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50 dark:bg-slate-900/50">
      <div class="flex items-center gap-2">
        <div class="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
          <UIcon name="i-lucide-map" class="text-base" />
        </div>
        <div>
          <h3 class="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
            이동 경로 지도
            <span v-if="displayedPoints.length > 0" class="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
              {{ displayedPoints.length }}개 장소
            </span>
          </h3>
        </div>
      </div>

      <!-- 우측 정보 및 경로 맞춤 버튼 -->
      <div class="flex items-center gap-2">
        <span v-if="displayedDistanceKm > 0" class="text-xs font-medium text-slate-500 dark:text-slate-400 hidden sm:inline-block">
          {{ selectedMapDate === 'all' ? '총 이동거리' : '해당일 이동거리' }}:
          <strong class="text-indigo-600 dark:text-indigo-400">{{ displayedDistanceKm.toFixed(1) }} km</strong>
        </span>

        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-maximize-2"
          :disabled="displayedPoints.length === 0"
          @click="fitRouteBounds"
          title="모든 경로가 보이도록 지도 확대/축소 맞춤"
        >
          경로 맞춤
        </UButton>
      </div>
    </div>

    <!-- 노드 색상 범례 툴바 -->
    <div class="px-3 py-1.5 bg-slate-50 dark:bg-slate-900/90 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
      <div class="flex items-center gap-3">
        <div class="flex items-center gap-1">
          <span class="w-3 h-3 rounded-full bg-rose-500 inline-block shadow-2xs"></span>
          <span class="font-semibold text-slate-700 dark:text-slate-200">출발 / 도착</span>
        </div>
        <div class="flex items-center gap-1">
          <span
            class="w-3 h-3 rounded-full inline-block shadow-2xs"
            :style="{ backgroundColor: currentColor.color }"
          ></span>
          <span class="font-semibold text-slate-700 dark:text-slate-200">
            이동 구간 ({{ currentColor.name.split(' ')[0] }})
          </span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="font-semibold text-slate-700 dark:text-slate-200">체류시간:</span>
          <div class="flex items-center gap-1">
            <span class="w-2.5 h-2.5 rounded-full bg-indigo-400 inline-block" title="15분 미만 (연한 남색)"></span>
            <span class="text-[10px]">15m↓</span>
            <span class="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" title="15~30분 (기본 남색)"></span>
            <span class="text-[10px]">30m</span>
            <span class="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" title="30분~1시간 (선명한 딥남색)"></span>
            <span class="text-[10px]">1h</span>
            <span class="w-2.5 h-2.5 rounded-full bg-indigo-800 inline-block" title="1~3시간 (진한 남색)"></span>
            <span class="text-[10px]">3h</span>
            <span class="w-2.5 h-2.5 rounded-full bg-indigo-950 inline-block" title="3시간 이상 (가장 짙은 남색)"></span>
            <span class="text-[10px]">3h↑</span>
          </div>
        </div>
      </div>
      <div class="text-[10px] text-slate-400 flex items-center gap-2">
        <span>* 진할수록 오래 머문 장소</span>
        <span class="hidden sm:inline text-indigo-600 dark:text-indigo-400 font-semibold flex items-center gap-0.5">
          <UIcon name="i-lucide-move" class="text-xs inline" /> 마커 드래그로 위치 변경 가능
        </span>
      </div>
    </div>

    <!-- 일자별 분리 선택 탭 바 (날짜 chip 선택 시 사이드바 및 상단 날짜와 연동) -->
    <div
      v-if="availableDateList.length > 0"
      class="px-3 py-2 bg-slate-100/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto custom-scrollbar text-xs"
    >
      <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0 mr-1 flex items-center gap-1">
        <UIcon name="i-lucide-calendar-days" class="text-xs" /> 일자 선택:
      </span>

      <!-- 전체 일자 버튼 -->
      <button
        @click="selectMapDate('all')"
        :class="[
          'px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-all flex items-center gap-1',
          selectedMapDate === 'all'
            ? 'bg-primary-600 text-white shadow-xs'
            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
        ]"
      >
        <span>전체 일자 ({{ availableDateList.length }}일)</span>
      </button>

      <!-- 개별 날짜 탭 버튼들 (지도 날짜 chip) -->
      <button
        v-for="d in availableDateList"
        :key="d"
        @click="selectMapDate(d)"
        :class="[
          'px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-all flex items-center gap-1.5',
          selectedMapDate === d
            ? 'bg-primary-600 text-white shadow-xs ring-1 ring-primary-500'
            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
        ]"
      >
        <span
          class="w-2 h-2 rounded-full shrink-0"
          :class="selectedMapDate === d ? 'bg-white' : 'bg-primary-500'"
        ></span>
        <span>{{ formatDateLabel(d) }}</span>
        <span v-if="pointsByDate.has(d)" class="text-[10px] opacity-80">({{ pointsByDate.get(d)?.length }}곳)</span>
      </button>
    </div>

    <!-- Leaflet 지도 컨테이너 -->
    <div class="relative flex-1 w-full min-h-[420px] z-0">
      <div ref="mapContainerRef" class="w-full h-full"></div>

      <!-- 좌표 없음 안내 오버레이 -->
      <div
        v-if="displayedPoints.length === 0"
        class="absolute inset-0 bg-slate-50/80 dark:bg-slate-900/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center z-10"
      >
        <div class="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mb-3">
          <UIcon name="i-lucide-map-pin-off" class="text-2xl" />
        </div>
        <p class="font-bold text-sm text-slate-700 dark:text-slate-200">표시할 위치 좌표 정보가 없습니다</p>
        <p class="text-xs text-slate-400 mt-1 max-w-sm">
          선택한 기간에 좌표(위도/경도)가 기록된 활동 내역이 없습니다. 다른 날짜를 선택하거나 Google 타임라인 데이터를 확인해보세요.
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet';
import dayjs from 'dayjs';
import { getNodeColorInfo } from '~/utils/nodeColor';

const { currentColor } = useActivityTheme();

const props = defineProps<{
  items: any[];
  selectedId?: string | null;
  selectedDate?: string;
  allDates?: string[];
}>();

const emit = defineEmits<{
  (e: 'select', itemId: string): void;
  (e: 'update:selectedDate', date: string): void;
  (e: 'changeDate', date: string): void;
  (e: 'locationUpdated', event: any): void;
}>();

const mapContainerRef = ref<HTMLDivElement | null>(null);
let leafletInstance: typeof import('leaflet') | null = null;
let leafletMap: LType.Map | null = null;
let markersLayer: LType.LayerGroup | null = null;
let polylinesLayerGroup: LType.LayerGroup | null = null;
const markerMap = new Map<string, LType.Marker>();
const polylineMap = new Map<string, LType.Polyline>();
let isUpdatingFromDrag = false;

// 선택된 지도 일자 ('all' 또는 특정 'YYYY-MM-DD')
const selectedMapDate = ref<string>(props.selectedDate || 'all');

// 1. 유효한 좌표를 가진 항목 필터링
const validPoints = computed(() => {
  if (!props.items || !Array.isArray(props.items)) return [];

  return props.items
    .filter(item => {
      const lat = typeof item.lat === 'number' ? item.lat : parseFloat(item.lat);
      const lng = typeof item.lng === 'number' ? item.lng : parseFloat(item.lng);
      return !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;
    })
    .map(item => ({
      ...item,
      lat: typeof item.lat === 'number' ? item.lat : parseFloat(item.lat),
      lng: typeof item.lng === 'number' ? item.lng : parseFloat(item.lng)
    }));
});

// 2. 일 단위(YYYY-MM-DD)로 장소 그룹화 및 일자 내 시간순(오름차순) 정렬
const pointsByDate = computed(() => {
  const groups = new Map<string, any[]>();

  for (const p of validPoints.value) {
    const dateKey = p.journal_date || (p.timestamp ? p.timestamp.split('T')[0] : 'unknown');
    if (!groups.has(dateKey)) {
      groups.set(dateKey, []);
    }
    groups.get(dateKey)!.push(p);
  }

  // 각 일자 내에서는 시간순(과거->최신)으로 정렬하여 정확한 하루 이동 경로 형성
  for (const [_, list] of groups.entries()) {
    list.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  return groups;
});

// 존재하는 모든 일자 목록 (서버 allDates와 현재 points의 합집합, 최신순 정렬)
const availableDateList = computed(() => {
  const set = new Set<string>();
  if (props.allDates && Array.isArray(props.allDates)) {
    props.allDates.forEach(d => { if (d) set.add(d); });
  }
  for (const d of pointsByDate.value.keys()) {
    if (d && d !== 'unknown') set.add(d);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
});

// 현재 지도에 표시할 포인트 목록
const displayedPoints = computed(() => {
  if (selectedMapDate.value === 'all') {
    const list: any[] = [];
    for (const d of availableDateList.value) {
      list.push(...(pointsByDate.value.get(d) || []));
    }
    return list;
  }
  return pointsByDate.value.get(selectedMapDate.value) || [];
});

const formatDateLabel = (dateStr: string) => {
  if (!dateStr || dateStr === 'unknown') return '미정';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parseInt(parts[1])}월 ${parseInt(parts[2])}일`;
  }
  return dateStr;
};

// Haversine 거리 계산 함수 (km)
function calcDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// 현재 표시 중인 경로들의 이동거리(km) 계산
const displayedDistanceKm = computed(() => {
  const targetDates = selectedMapDate.value === 'all'
    ? availableDateList.value
    : [selectedMapDate.value];

  let total = 0;
  for (const d of targetDates) {
    const pts = pointsByDate.value.get(d) || [];
    if (pts.length < 2) continue;
    for (let i = 0; i < pts.length - 1; i++) {
      total += calcDistance(pts[i].lat, pts[i].lng, pts[i + 1].lat, pts[i + 1].lng);
    }
  }
  return total;
});

const escapeHtml = (str: string) => {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

// 날짜 chip 선택 시 사이드바 및 상단 날짜와 연동
const selectMapDate = (dateKey: string) => {
  selectedMapDate.value = dateKey;
  const targetDate = dateKey === 'all' ? '' : dateKey;
  emit('update:selectedDate', targetDate);
  emit('changeDate', targetDate);
  initOrUpdateMap(true);
};

// 마커 팝업 HTML 생성 함수
const getPopupHtml = (
  p: any,
  idx: number,
  dateKey: string,
  colorInfo: any,
  markerBgColor: string
) => {
  const time = p.timestamp.includes('T') ? p.timestamp.split('T')[1].substring(0, 5) : dayjs(p.timestamp).format('HH:mm');

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 12px; min-width: 220px; line-height: 1.4;">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
        <span style="background: ${markerBgColor}; color: white; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 9999px;">
          ${dateKey} #${idx + 1} · ${colorInfo.badgeText}
        </span>
        <span style="font-size: 11px; color: #64748b; font-family: monospace; font-weight: 600;">${time}</span>
      </div>
      <div style="font-weight: 700; font-size: 13px; color: #0f172a; margin-bottom: 4px;">
        ${escapeHtml(p.custom_title || p.title)}
        ${p.custom_title && p.custom_title !== p.title ? `<div style="font-size: 10px; font-weight: 500; color: #94a3b8; margin-top: 1px;">(원본: ${escapeHtml(p.title)})</div>` : ''}
      </div>
      ${p.description ? `<div style="font-size: 11px; color: #475569; margin-bottom: 6px; word-break: break-all;">${escapeHtml(p.description)}</div>` : ''}
      <div style="font-size: 11px; color: #475569; margin-bottom: 6px; background: #f8fafc; padding: 4px 8px; border-radius: 6px; border: 1px solid #e2e8f0;">
        ${colorInfo.isActivity ? '🚗' : '⏱️'} <strong>${colorInfo.desc}</strong>
      </div>
      <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px solid #f1f5f9; padding-top: 6px; margin-top: 4px;">
        <span style="font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 4px; ${
          p.isIncludedInJournal
            ? 'background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0;'
            : 'background: #f1f5f9; color: #64748b; border: 1px solid #e2e8f0;'
        }">
          ${p.isIncludedInJournal ? '✓ 일기 반영됨' : '미반영'}
        </span>
        <span style="font-size: 10px; color: #6366f1; font-weight: 600; display: inline-flex; align-items: center; gap: 2px;" title="지도의 마커를 잡고 끌어 원하는 위치로 옮길 수 있습니다.">
          ✋ 드래그로 위치 이동
        </span>
      </div>
    </div>
  `;
};

// 특정 일자의 경로선(Polyline) 실시간 갱신
const updatePolylineForDate = (dateKey: string) => {
  const pts = pointsByDate.value.get(dateKey) || [];
  if (pts.length > 1 && polylineMap.has(dateKey)) {
    const latLngs = pts.map(pt => [pt.lat, pt.lng] as LType.LatLngTuple);
    polylineMap.get(dateKey)?.setLatLngs(latLngs);
  }
};

const initOrUpdateMap = async (shouldFit = true) => {
  if (typeof window === 'undefined' || !mapContainerRef.value) return;

  if (!leafletInstance) {
    leafletInstance = (await import('leaflet')).default;
  }
  const L = leafletInstance;

  // 1. 지도 인스턴스 초기화 (최초 1회)
  if (!leafletMap) {
    leafletMap = L.map(mapContainerRef.value, {
      zoomControl: true,
      attributionControl: false
    }).setView([37.5665, 126.9780], 12);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(leafletMap);

    markersLayer = L.layerGroup().addTo(leafletMap);
    polylinesLayerGroup = L.layerGroup().addTo(leafletMap);
  }

  // 2. 기존 마커 및 경로선 정리
  if (markersLayer) {
    markersLayer.clearLayers();
  }
  if (polylinesLayerGroup) {
    polylinesLayerGroup.clearLayers();
  }
  markerMap.clear();
  polylineMap.clear();

  // 3. 렌더링 대상 일자 목록 결정
  const targetDates = selectedMapDate.value === 'all'
    ? availableDateList.value
    : [selectedMapDate.value];

  targetDates.forEach((dateKey) => {
    const pts = pointsByDate.value.get(dateKey) || [];
    if (pts.length === 0) return;

    const dayLatLngs: LType.LatLngTuple[] = [];

    pts.forEach((p, idx) => {
      const lat = p.lat as number;
      const lng = p.lng as number;
      const pos: LType.LatLngTuple = [lat, lng];
      dayLatLngs.push(pos);

      const isStart = idx === 0;
      const isEnd = idx === pts.length - 1 && pts.length > 1;
      const isSelected = props.selectedId === p.id;

      // 머문 시간(체류 시간) 또는 이동 시간
      const durationMins = p.duration_minutes ?? 0;

      // 색상 결정: 시작/끝 노드는 빨간색, 이동 구간은 사용자 설정 색상, 경유지는 머문 시간에 비례하는 남색 그라데이션
      const colorInfo = getNodeColorInfo(
        isStart,
        isEnd,
        durationMins,
        p.is_activity,
        p.activity_type,
        p.distance_meters,
        currentColor.value
      );
      const markerBgColor = colorInfo.color;

      const borderStyle = isSelected ? '4px solid #f59e0b' : '2px solid white';
      const scaleStyle = isSelected ? 'transform: scale(1.3); z-index: 1000;' : '';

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
        " title="#${idx + 1} ${colorInfo.label} (드래그하여 위치 이동 가능)">
          ${idx + 1}
        </div>
      `;

      const customIcon = L.divIcon({
        className: 'activity-route-pin',
        html: iconHtml,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });

      const popupContent = getPopupHtml(p, idx, dateKey, colorInfo, markerBgColor);

      // 드래그 가능한 마커 생성 (draggable: true)
      const marker = L.marker(pos, {
        icon: customIcon,
        draggable: true
      }).bindPopup(popupContent);

      marker.on('click', () => {
        emit('select', p.id);
      });

      // 마커 드래그 시작 시 팝업 닫기
      marker.on('dragstart', () => {
        marker.closePopup();
      });

      // 마커 드래그 종료 시: 새 좌표 획득, 역지오코딩 및 DB 갱신 API 호출
      marker.on('dragend', async () => {
        const newLatLng = marker.getLatLng();
        const prevLat = lat;
        const prevLng = lng;

        // 드래그 중 임시 안내 팝업 표출
        marker.setPopupContent(`
          <div style="font-family: sans-serif; font-size: 12px; padding: 6px 4px; text-align: center;">
            <div style="font-weight: 700; color: #4f46e5; margin-bottom: 2px;">📍 새 위치 주소 갱신 중...</div>
            <div style="font-size: 11px; color: #64748b;">좌표(${newLatLng.lat.toFixed(4)}, ${newLatLng.lng.toFixed(4)})의 도로명 및 장소명을 검색하고 있습니다.</div>
          </div>
        `).openPopup();

        try {
          isUpdatingFromDrag = true;
          const res = await $fetch<{
            success: boolean;
            event: any;
            message: string;
          }>('/api/events/update-location', {
            method: 'POST',
            body: {
              id: p.id,
              lat: newLatLng.lat,
              lng: newLatLng.lng
            }
          });

          if (res?.success && res.event) {
            // 로컬 포인트 속성 즉시 갱신
            p.lat = res.event.lat;
            p.lng = res.event.lng;
            p.title = res.event.title;
            p.description = res.event.description;

            // 팝업 내용 갱신
            const updatedPopupHtml = getPopupHtml(p, idx, dateKey, colorInfo, markerBgColor);
            marker.setPopupContent(updatedPopupHtml).openPopup();

            // 해당 일자의 Polyline 경로선 실시간 갱신
            updatePolylineForDate(dateKey);

            // 상위 컴포넌트로 변경 사실 전달
            emit('locationUpdated', res.event);
          }
        } catch (err: any) {
          console.error('노드 위치 변경 실패:', err);
          marker.setLatLng([prevLat, prevLng]);
          marker.setPopupContent(getPopupHtml(p, idx, dateKey, colorInfo, markerBgColor)).openPopup();
          alert(`위치 변경에 실패했습니다: ${err.data?.statusMessage || err.message}`);
        } finally {
          setTimeout(() => {
            isUpdatingFromDrag = false;
          }, 600);
        }
      });

      markerMap.set(p.id, marker);

      if (markersLayer) {
        markersLayer.addLayer(marker);
      }
    });

    // 해당 일자의 이동 경로선(Polyline)
    if (dayLatLngs.length > 1 && leafletMap && polylinesLayerGroup) {
      const polyline = L.polyline(dayLatLngs, {
        color: '#4f46e5',
        weight: 3.5,
        opacity: 0.8,
        dashArray: '6, 6',
        lineCap: 'round',
        lineJoin: 'round'
      });
      polylinesLayerGroup.addLayer(polyline);
      polylineMap.set(dateKey, polyline);
    }
  });

  // 4. 지도 영역 맞춤 (지정된 경우에만)
  if (shouldFit) {
    fitRouteBounds();
  }
};

const fitRouteBounds = () => {
  if (!leafletMap || !leafletInstance || displayedPoints.value.length === 0) return;
  const latLngs = displayedPoints.value.map(p => [p.lat, p.lng] as LType.LatLngTuple);
  const bounds = leafletInstance.latLngBounds(latLngs);
  leafletMap.fitBounds(bounds, {
    padding: [45, 45],
    maxZoom: 16
  });
};

// 상위 컴포넌트(activity.vue)에서 날짜 변경 시 지도 선택 일자 동기화
watch(() => props.selectedDate, (newDate) => {
  const target = (!newDate || newDate === '') ? 'all' : newDate;
  if (selectedMapDate.value !== target) {
    selectedMapDate.value = target;
    nextTick(() => {
      initOrUpdateMap(true);
    });
  }
});

// 선택된 항목 변경 감지 시 마커 포커스
watch(() => props.selectedId, (newId) => {
  if (!newId || !leafletMap) return;

  const targetItem = validPoints.value.find(p => p.id === newId);
  if (targetItem) {
    const itemDate = targetItem.journal_date || (targetItem.timestamp ? targetItem.timestamp.split('T')[0] : '');
    if (selectedMapDate.value !== 'all' && selectedMapDate.value !== itemDate) {
      selectedMapDate.value = itemDate;
      emit('update:selectedDate', itemDate);
      initOrUpdateMap(true);
    }
  }

  nextTick(() => {
    const marker = markerMap.get(newId);
    if (marker && leafletMap) {
      leafletMap.flyTo(marker.getLatLng(), Math.max(leafletMap.getZoom(), 15), {
        duration: 0.5
      });
      marker.openPopup();
    }
  });
});

watch(() => props.items, () => {
  if (isUpdatingFromDrag) return;
  nextTick(() => {
    initOrUpdateMap(false);
  });
}, { deep: true });

watch(currentColor, () => {
  nextTick(() => {
    initOrUpdateMap(false);
  });
});

onMounted(() => {
  nextTick(() => {
    initOrUpdateMap(true);
    setTimeout(() => {
      leafletMap?.invalidateSize();
    }, 300);
  });
});

onBeforeUnmount(() => {
  if (leafletMap) {
    leafletMap.remove();
    leafletMap = null;
  }
});
</script>

<template>
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
    <!-- 좌측: 인터랙티브 지오펜스 지도 -->
    <div class="lg:col-span-8 flex flex-col gap-2">
      <!-- 지도 상단 툴바 -->
      <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/80 dark:border-zinc-800 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-map" class="text-gof-600 dark:text-gof-300 text-sm" />
            <span>표시 위치 {{ items.length }}곳</span>
          </span>
          <span class="hidden sm:inline-flex items-center gap-2 text-[10px] text-zinc-500 dark:text-zinc-400">
            <span class="inline-flex items-center gap-1"><i class="w-2 h-2 rounded-full bg-primary-600 inline-block" />내 커스텀</span>
            <span class="inline-flex items-center gap-1"><i class="w-2 h-2 rounded-full bg-gof-600 inline-block" />커스텀</span>
            <span class="inline-flex items-center gap-1"><i class="w-2 h-2 rounded-full bg-primary-500 inline-block" />네이버</span>
            <span class="inline-flex items-center gap-1"><i class="w-2 h-2 rounded-full bg-amber-500 inline-block" />카카오</span>
          </span>
        </div>

        <div class="flex items-center gap-1.5">
          <UButton
            size="xs"
            :color="isAddMode ? 'primary' : 'neutral'"
            :variant="isAddMode ? 'solid' : 'outline'"
            icon="i-lucide-map-pin-plus"
            @click="toggleAddMode"
            title="지도의 원하는 지점을 클릭해 새 저장 위치를 바로 등록합니다"
          >
            {{ isAddMode ? '지도 클릭 대기 중...' : '지도 클릭 추가' }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-maximize-2"
            @click="fitAllMarkers"
            title="표시된 모든 위치가 보이도록 지도 맞춤"
          >
            전체 보기
          </UButton>
        </div>
      </div>

      <!-- 지도 캔버스 -->
      <div
        :class="[
          'relative w-full h-[520px] rounded-xl overflow-hidden border z-0 transition-colors',
          isAddMode
            ? 'border-gof-500 ring-2 ring-gof-500/30 cursor-crosshair'
            : 'border-zinc-200 dark:border-zinc-800'
        ]"
      >
        <div ref="mapContainerRef" class="w-full h-full"></div>

        <!-- 추가 모드 안내 배너 -->
        <div
          v-if="isAddMode"
          class="absolute top-3 left-1/2 -translate-x-1/2 z-[400] px-3 py-1.5 rounded-full bg-gof-600 text-white text-[11px] font-semibold shadow-md flex items-center gap-1.5 pointer-events-none"
        >
          <UIcon name="i-lucide-crosshair" class="text-xs" />
          <span>지도의 원하는 위치를 클릭하세요 (ESC 또는 버튼 재클릭으로 취소)</span>
        </div>

        <!-- 로딩 오버레이 -->
        <div
          v-if="loading"
          class="absolute inset-0 z-[400] bg-white/60 dark:bg-zinc-950/60 backdrop-blur-[1px] flex items-center justify-center text-xs text-zinc-600 dark:text-zinc-300"
        >
          <UIcon name="i-lucide-loader" class="animate-spin text-lg mr-2" />
          <span>지도 위치를 불러오는 중...</span>
        </div>
      </div>
    </div>

    <!-- 우측: 선택 위치 실시간 편집 패널 / 신규 추가 패널 -->
    <div class="lg:col-span-4 flex flex-col gap-3">
      <!-- 신규 지도 클릭 추가 폼 -->
      <div
        v-if="draftNewPoint"
        class="p-4 rounded-xl bg-gof-50/70 dark:bg-gof-900/30 border border-gof-300 dark:border-gof-700 space-y-3 text-xs"
      >
        <div class="flex items-center justify-between">
          <span class="font-bold text-gof-800 dark:text-gof-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-map-pin-plus" class="text-sm" />
            <span>새 위치 등록 ({{ isAdmin ? '시스템 공용' : '내 커스텀' }})</span>
          </span>
          <button
            type="button"
            @click="cancelDraftNew"
            class="text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
          >
            <UIcon name="i-lucide-x" class="text-sm" />
          </button>
        </div>

        <div class="space-y-2.5">
          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">표시명 *</label>
            <input
              type="text"
              v-model="draftNewPoint.title"
              placeholder="예: 우리 집, 단골 카페"
              class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-gof-500"
            />
          </div>

          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">상세 주소 (선택)</label>
            <input
              type="text"
              v-model="draftNewPoint.address"
              placeholder="도로명 또는 지번 주소"
              class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-gof-500"
            />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] text-zinc-500 mb-0.5">위도 (lat)</label>
              <input
                type="number"
                step="0.00001"
                v-model.number="draftNewPoint.lat"
                @input="updateDraftCircle"
                class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-[11px] font-mono"
              />
            </div>
            <div>
              <label class="block text-[11px] text-zinc-500 mb-0.5">경도 (lng)</label>
              <input
                type="number"
                step="0.00001"
                v-model.number="draftNewPoint.lng"
                @input="updateDraftCircle"
                class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-[11px] font-mono"
              />
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-zinc-600 dark:text-zinc-300">지오펜스 반경</label>
              <span class="font-mono font-bold text-gof-700 dark:text-gof-300">{{ draftNewPoint.radius }}m</span>
            </div>
            <input
              type="range"
              min="10"
              max="500"
              step="10"
              v-model.number="draftNewPoint.radius"
              @input="updateDraftCircle"
              class="w-full accent-teal-600 cursor-pointer"
            />
            <div class="flex items-center gap-1 mt-1">
              <button
                v-for="preset in [30, 50, 100, 200]"
                :key="preset"
                type="button"
                @click="draftNewPoint.radius = preset; updateDraftCircle()"
                class="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[10px] font-mono hover:border-gof-500 cursor-pointer"
              >
                {{ preset }}m
              </button>
            </div>
          </div>

          <div class="flex items-center justify-end gap-1.5 pt-1">
            <UButton size="xs" color="neutral" variant="ghost" @click="cancelDraftNew">취소</UButton>
            <UButton
              size="xs"
              color="primary"
              icon="i-lucide-check"
              :loading="isCreating"
              @click="submitDraftNew"
            >
              등록
            </UButton>
          </div>
        </div>
      </div>

      <!-- 선택된 기존 위치 편집 폼 -->
      <div
        v-else-if="selectedItem"
        class="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-3 text-xs"
      >
        <div class="flex items-center justify-between gap-2 pb-2 border-b border-zinc-100 dark:border-zinc-800">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">#{{ selectedItem.id }}</span>
            <span
              :class="[
                'text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0',
                isPersonalItem(selectedItem)
                  ? 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border-primary-200 dark:border-primary-800'
                  : 'bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border-gof-200 dark:border-gof-700'
              ]"
            >
              {{ isPersonalItem(selectedItem) ? '내 커스텀' : getSystemSourceLabel(selectedItem.source) }}
            </span>
          </div>
          <span class="text-[10px] text-zinc-500 dark:text-zinc-400">핀 드래그로 좌표 이동 가능</span>
        </div>

        <div class="space-y-2.5">
          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">표시명 (지오펜스 이름)</label>
            <input
              type="text"
              v-model="editForm.title"
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-gof-500"
            />
          </div>

          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">상세 주소</label>
            <input
              type="text"
              v-model="editForm.address"
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-gof-500"
            />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] text-zinc-500 mb-0.5">위도 (lat)</label>
              <input
                type="number"
                step="0.00001"
                v-model.number="editForm.lat"
                @input="syncSelectedOverlay"
                class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-[11px] font-mono"
              />
            </div>
            <div>
              <label class="block text-[11px] text-zinc-500 mb-0.5">경도 (lng)</label>
              <input
                type="number"
                step="0.00001"
                v-model.number="editForm.lng"
                @input="syncSelectedOverlay"
                class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-[11px] font-mono"
              />
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-zinc-600 dark:text-zinc-300">지오펜스 반경</label>
              <div class="flex items-center gap-1">
                <input
                  type="number"
                  min="10"
                  max="1000"
                  step="10"
                  v-model.number="editForm.radius"
                  @input="syncSelectedOverlay"
                  class="w-16 text-center bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-md px-1 py-0.5 text-[11px] font-mono font-bold text-gof-700 dark:text-gof-300"
                />
                <span class="text-[11px] text-zinc-500 dark:text-zinc-400">m</span>
              </div>
            </div>
            <input
              type="range"
              min="10"
              max="500"
              step="10"
              v-model.number="editForm.radius"
              @input="syncSelectedOverlay"
              class="w-full accent-teal-600 cursor-pointer"
            />
            <div class="flex items-center gap-1 mt-1">
              <button
                v-for="preset in [30, 50, 100, 200, 300]"
                :key="preset"
                type="button"
                @click="editForm.radius = preset; syncSelectedOverlay()"
                class="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-[10px] font-mono hover:border-gof-500 cursor-pointer"
              >
                {{ preset }}m
              </button>
            </div>
          </div>

          <div class="flex items-center justify-between gap-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash"
              :disabled="!canDeleteItem(selectedItem)"
              :loading="isDeleting"
              @click="deleteSelected"
              :title="canDeleteItem(selectedItem) ? '이 위치 삭제' : '시스템 공용 위치는 관리자만 삭제할 수 있습니다'"
            >
              삭제
            </UButton>

            <UButton
              size="xs"
              color="primary"
              icon="i-lucide-save"
              :loading="isSaving"
              @click="saveSelected"
            >
              {{ !isPersonalItem(selectedItem) && !isAdmin ? '내 커스텀으로 저장' : '변경사항 저장' }}
            </UButton>
          </div>
        </div>

        <!-- 같은 반경 내 겹치는 위치 목록 -->
        <div
          v-if="nearbyOverlappingItems.length > 0"
          class="pt-2.5 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5"
        >
          <p class="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            인접/반경 중복 위치 ({{ nearbyOverlappingItems.length }}개)
          </p>
          <div class="max-h-36 overflow-y-auto space-y-1 pr-0.5">
            <button
              v-for="nb in nearbyOverlappingItems"
              :key="nb.item.id"
              type="button"
              @click="selectLocation(nb.item, true)"
              class="w-full text-left px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 hover:bg-gof-50 dark:hover:bg-gof-950/40 border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <span class="truncate font-medium text-zinc-700 dark:text-zinc-200">
                #{{ nb.item.id }} {{ nb.item.title }}
              </span>
              <span class="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                {{ nb.dist }}m · {{ nb.item.radius ?? 30 }}m
              </span>
            </button>
          </div>
        </div>
      </div>

      <!-- 미선택 안내 상태 -->
      <div
        v-else
        class="p-5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-800 text-center space-y-2 text-xs text-zinc-500"
      >
        <UIcon name="i-lucide-mouse-pointer-click" class="text-2xl text-gof-600 dark:text-gof-300 mx-auto" />
        <p class="font-semibold text-zinc-700 dark:text-zinc-200">지도에서 위치를 클릭해 편집하세요</p>
        <p class="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
          핀을 클릭하면 이름·주소·반경 원 크기를 실시간으로 조절하고, 핀을 드래그해 정확한 GPS 좌표로 옮길 수 있습니다.
        </p>
      </div>

      <!-- 빠른 위치 이동 목록 (현재 필터된 위치) -->
      <div class="flex-1 min-h-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col gap-2 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-semibold text-zinc-600 dark:text-zinc-300 text-[11px]">위치 목록 ({{ items.length }})</span>
          <span class="text-[10px] text-zinc-500 dark:text-zinc-400">클릭 시 지도 이동</span>
        </div>
        <div class="max-h-[210px] overflow-y-auto space-y-1 pr-0.5">
          <button
            v-for="item in items"
            :key="item.id"
            type="button"
            @click="selectLocation(item, true)"
            :class="[
              'w-full text-left px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 transition-colors cursor-pointer',
              selectedItem?.id === item.id
                ? 'bg-gof-50 dark:bg-gof-900/50 border-gof-400 dark:border-gof-700 text-gof-800 dark:text-gof-200'
                : 'bg-zinc-50/70 dark:bg-zinc-800/40 border-transparent hover:border-zinc-200 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-300'
            ]"
          >
            <div class="min-w-0 flex items-center gap-1.5">
              <span
                class="w-2 h-2 rounded-full shrink-0"
                :style="{ backgroundColor: getPinColor(item) }"
              />
              <span class="truncate font-medium">{{ item.title }}</span>
            </div>
            <span class="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
              {{ item.radius ?? 30 }}m
            </span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet';
import type { LocationCacheItem } from '#shared/types/domain';
import { DEFAULT_MAP_CENTER, escapeMapHtml, useLeafletMap } from '~/composables/useLeafletMap';

const DEFAULT_RADIUS_METERS = 30;

const props = defineProps<{
  items: LocationCacheItem[];
  loading?: boolean;
  isAdmin: boolean;
  focusId?: number | null;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'clearFocus'): void;
}>();

const { notifySuccess, notifyError, notifyWarning, confirmAction } = useAppFeedback();
const { mapContainerRef, ensureMap, getMap, fitPoints } = useLeafletMap(13);

const selectedItem = ref<LocationCacheItem | null>(null);
const editForm = reactive({
  title: '',
  address: '',
  lat: 0,
  lng: 0,
  radius: DEFAULT_RADIUS_METERS
});

const isAddMode = ref(false);
const draftNewPoint = ref<{
  title: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
} | null>(null);

const isSaving = ref(false);
const isCreating = ref(false);
const isDeleting = ref(false);

let itemsLayer: LType.LayerGroup | null = null;
let activeLayer: LType.LayerGroup | null = null;
let draftLayer: LType.LayerGroup | null = null;
let mapClickBound = false;

const isPersonalItem = (item: LocationCacheItem) => {
  if (item.scope === 'personal') return true;
  if (item.scope === 'system') return false;
  return item.owner_admin_yn === 'N';
};

const canDeleteItem = (item: LocationCacheItem) => {
  return isPersonalItem(item) || props.isAdmin;
};

const getSystemSourceLabel = (source?: string) => {
  switch (source) {
    case 'custom': return '커스텀';
    case 'naver': return '네이버';
    case 'google': return '구글';
    case 'kakao': return '카카오';
    case 'osm': return 'OSM';
    default: return source ? source.toUpperCase() : '기타';
  }
};

const getPinColor = (item: LocationCacheItem): string => {
  if (isPersonalItem(item)) return '#00a155'; // primary-600 (내 커스텀)
  switch (item.source) {
    case 'custom': return '#505f6d'; // gof-500 (시스템 커스텀)
    case 'naver': return '#00c16a'; // primary-500
    case 'google': return '#3f4e5b'; // gof-600
    case 'kakao': return '#d97706'; // amber-600
    default: return '#71717a'; // zinc-500
  }
};

const calcDistanceMeters = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const nearbyOverlappingItems = computed(() => {
  const cur = selectedItem.value;
  if (!cur) return [];
  const curRadius = Number(editForm.radius || cur.radius || DEFAULT_RADIUS_METERS);
  return props.items
    .filter(other => other.id !== cur.id)
    .map(other => {
      const dist = Math.round(calcDistanceMeters(editForm.lat, editForm.lng, other.lat, other.lng));
      const maxR = Math.max(curRadius, Number(other.radius || DEFAULT_RADIUS_METERS));
      return { item: other, dist, maxR };
    })
    .filter(entry => entry.dist <= Math.max(entry.maxR, 60))
    .sort((a, b) => a.dist - b.dist);
});

const getErrorMessage = (err: unknown): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || '알 수 없는 오류';
};

const toggleAddMode = () => {
  isAddMode.value = !isAddMode.value;
  if (!isAddMode.value) {
    cancelDraftNew();
  }
};

const cancelDraftNew = () => {
  draftNewPoint.value = null;
  isAddMode.value = false;
  draftLayer?.clearLayers();
};

const updateDraftCircle = async () => {
  const ctx = await ensureMap();
  if (!ctx || !draftNewPoint.value) return;
  const { L, map } = ctx;
  if (!draftLayer) draftLayer = L.layerGroup().addTo(map);
  draftLayer.clearLayers();

  const { lat, lng, radius } = draftNewPoint.value;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  L.circle([lat, lng], {
    radius: Math.max(10, Math.min(1000, Number(radius) || DEFAULT_RADIUS_METERS)),
    color: '#00a155',
    fillColor: '#00c16a',
    fillOpacity: 0.22,
    weight: 2,
    dashArray: '5, 5'
  }).addTo(draftLayer);

  const marker = L.marker([lat, lng], {
    draggable: true,
    icon: L.divIcon({
      className: 'geofence-draft-pin',
      html: `<div style="background:#00a155;width:22px;height:22px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;">+</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    })
  }).addTo(draftLayer);

  marker.on('dragend', () => {
    const pos = marker.getLatLng();
    if (draftNewPoint.value) {
      draftNewPoint.value.lat = Number(pos.lat.toFixed(6));
      draftNewPoint.value.lng = Number(pos.lng.toFixed(6));
      updateDraftCircle();
    }
  });
};

const syncSelectedOverlay = async () => {
  const ctx = await ensureMap();
  if (!ctx) return;
  const { L, map } = ctx;
  if (!activeLayer) activeLayer = L.layerGroup().addTo(map);
  activeLayer.clearLayers();

  const cur = selectedItem.value;
  if (!cur) return;
  if (!Number.isFinite(editForm.lat) || !Number.isFinite(editForm.lng)) return;

  const color = getPinColor(cur);
  const clampedR = Math.max(10, Math.min(1000, Math.round(Number(editForm.radius) || DEFAULT_RADIUS_METERS)));

  const circle = L.circle([editForm.lat, editForm.lng], {
    radius: clampedR,
    color,
    fillColor: color,
    fillOpacity: 0.22,
    weight: 2.5
  }).addTo(activeLayer);

  const marker = L.marker([editForm.lat, editForm.lng], {
    draggable: true,
    zIndexOffset: 1000,
    icon: L.divIcon({
      className: 'geofence-selected-pin',
      html: `<div style="background:${color};width:24px;height:24px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 3px ${color}55,0 3px 8px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:800;">●</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    })
  }).addTo(activeLayer);

  marker.on('drag', () => {
    const pos = marker.getLatLng();
    circle.setLatLng(pos);
  });

  marker.on('dragend', () => {
    const pos = marker.getLatLng();
    editForm.lat = Number(pos.lat.toFixed(6));
    editForm.lng = Number(pos.lng.toFixed(6));
    circle.setLatLng(pos);
  });
};

const selectLocation = async (item: LocationCacheItem, panTo = false) => {
  cancelDraftNew();
  selectedItem.value = item;
  editForm.title = item.title || '';
  editForm.address = item.address || '';
  editForm.lat = Number(item.lat.toFixed(6));
  editForm.lng = Number(item.lng.toFixed(6));
  editForm.radius = item.radius ?? DEFAULT_RADIUS_METERS;

  await renderBaseMarkers();
  await syncSelectedOverlay();

  if (panTo) {
    const map = getMap();
    if (map) {
      map.setView([item.lat, item.lng], Math.max(map.getZoom(), 17), { animate: true });
    }
  }
};

const renderBaseMarkers = async (shouldFit = false) => {
  const ctx = await ensureMap();
  if (!ctx) return;
  const { L, map } = ctx;

  if (!itemsLayer) itemsLayer = L.layerGroup().addTo(map);
  if (!activeLayer) activeLayer = L.layerGroup().addTo(map);
  if (!draftLayer) draftLayer = L.layerGroup().addTo(map);

  if (!mapClickBound) {
    mapClickBound = true;
    map.on('click', (e: LType.LeafletMouseEvent) => {
      if (!isAddMode.value) return;
      selectedItem.value = null;
      activeLayer?.clearLayers();
      draftNewPoint.value = {
        title: '',
        address: '',
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
        radius: DEFAULT_RADIUS_METERS
      };
      isAddMode.value = false;
      updateDraftCircle();
    });
  }

  itemsLayer.clearLayers();

  const validItems = props.items.filter(
    it => Number.isFinite(it.lat) && Number.isFinite(it.lng) && !(it.lat === 0 && it.lng === 0)
  );

  if (validItems.length === 0) {
    if (shouldFit) map.setView(DEFAULT_MAP_CENTER, 12);
    return;
  }

  const coords: LType.LatLngTuple[] = [];
  const selectedId = selectedItem.value?.id;

  for (const item of validItems) {
    coords.push([item.lat, item.lng]);
    if (item.id === selectedId) continue; // 선택된 항목은 activeLayer에서 드래그 가능하게 별도 렌더

    const color = getPinColor(item);
    const radius = Math.max(10, Math.min(1000, Number(item.radius) || DEFAULT_RADIUS_METERS));

    const circle = L.circle([item.lat, item.lng], {
      radius,
      color,
      fillColor: color,
      fillOpacity: 0.1,
      weight: 1.5
    });
    circle.on('click', () => {
      if (!isAddMode.value) selectLocation(item, false);
    });
    circle.addTo(itemsLayer);

    const safeTitle = escapeMapHtml(item.title);
    const marker = L.circleMarker([item.lat, item.lng], {
      radius: 6,
      color: '#ffffff',
      weight: 2,
      fillColor: color,
      fillOpacity: 0.95
    }).bindTooltip(`<strong>${safeTitle}</strong> (${radius}m)`, {
      direction: 'top',
      offset: [0, -6]
    });

    marker.on('click', () => {
      if (!isAddMode.value) selectLocation(item, false);
    });
    marker.addTo(itemsLayer);
  }

  if (shouldFit && coords.length > 0) {
    fitPoints(coords, [36, 36], 16);
  }
};

const fitAllMarkers = () => {
  const coords: LType.LatLngTuple[] = props.items
    .filter(it => Number.isFinite(it.lat) && Number.isFinite(it.lng) && !(it.lat === 0 && it.lng === 0))
    .map(it => [it.lat, it.lng]);
  if (coords.length > 0) {
    fitPoints(coords, [36, 36], 16);
  }
};

const saveSelected = async () => {
  const cur = selectedItem.value;
  if (!cur) return;
  const trimmedTitle = editForm.title.trim();
  if (!trimmedTitle) {
    notifyWarning('표시명 입력 필요', '장소 표시명을 입력해주세요.');
    return;
  }

  isSaving.value = true;
  try {
    const res = await $fetch<{
      success: boolean;
      id: number;
      title: string;
      address: string;
      lat: number;
      lng: number;
      radius: number;
      message?: string;
    }>('/api/settings/location-cache', {
      method: 'PUT',
      body: {
        id: cur.id,
        title: trimmedTitle,
        address: editForm.address.trim(),
        lat: editForm.lat,
        lng: editForm.lng,
        radius: Math.max(10, Math.min(1000, Math.round(Number(editForm.radius) || DEFAULT_RADIUS_METERS)))
      }
    });
    notifySuccess('저장 완료', res.message || `#${res.id} "${res.title}" 저장되었습니다.`);
    emit('refresh');
  } catch (err) {
    notifyError('저장 실패', getErrorMessage(err));
  } finally {
    isSaving.value = false;
  }
};

const submitDraftNew = async () => {
  if (!draftNewPoint.value) return;
  const title = draftNewPoint.value.title.trim();
  if (!title) {
    notifyWarning('표시명 입력 필요', '장소 표시명을 입력해주세요.');
    return;
  }

  isCreating.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/settings/location-cache', {
      method: 'POST',
      body: {
        title,
        address: draftNewPoint.value.address.trim(),
        lat: draftNewPoint.value.lat,
        lng: draftNewPoint.value.lng,
        radius: Math.max(10, Math.min(1000, Math.round(Number(draftNewPoint.value.radius) || DEFAULT_RADIUS_METERS)))
      }
    });
    notifySuccess('위치 등록 완료', res.message);
    cancelDraftNew();
    emit('refresh');
  } catch (err) {
    notifyError('위치 등록 실패', getErrorMessage(err));
  } finally {
    isCreating.value = false;
  }
};

const deleteSelected = async () => {
  const cur = selectedItem.value;
  if (!cur || !canDeleteItem(cur)) return;
  const ok = await confirmAction({
    title: '저장된 위치 삭제',
    message: `#${cur.id} "${cur.title}" 항목을 삭제하시겠습니까?`,
    confirmLabel: '삭제',
    destructive: true
  });
  if (!ok) return;

  isDeleting.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { id: cur.id }
    });
    notifySuccess('삭제 완료', res.message);
    selectedItem.value = null;
    activeLayer?.clearLayers();
    emit('refresh');
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err));
  } finally {
    isDeleting.value = false;
  }
};

const onKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && (isAddMode.value || draftNewPoint.value)) {
    cancelDraftNew();
  }
};

onMounted(async () => {
  window.addEventListener('keydown', onKeyDown);
  await nextTick();
  await renderBaseMarkers(!props.focusId);
  if (props.focusId) {
    const target = props.items.find(i => i.id === props.focusId);
    if (target) {
      await selectLocation(target, true);
      emit('clearFocus');
    }
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
});

watch(
  () => props.items,
  async (newItems) => {
    await nextTick();
    if (selectedItem.value) {
      const updated = newItems.find(i => i.id === selectedItem.value?.id);
      if (updated) {
        selectedItem.value = updated;
        editForm.title = updated.title || '';
        editForm.address = updated.address || '';
        editForm.lat = Number(updated.lat.toFixed(6));
        editForm.lng = Number(updated.lng.toFixed(6));
        editForm.radius = updated.radius ?? DEFAULT_RADIUS_METERS;
      }
    }
    await renderBaseMarkers(!selectedItem.value && !props.focusId);
    await syncSelectedOverlay();

    if (props.focusId) {
      const target = newItems.find(i => i.id === props.focusId);
      if (target) {
        await selectLocation(target, true);
        emit('clearFocus');
      }
    }
  }
);

watch(
  () => props.focusId,
  async (fid) => {
    if (!fid) return;
    const target = props.items.find(i => i.id === fid);
    if (target) {
      await selectLocation(target, true);
      emit('clearFocus');
    }
  }
);
</script>

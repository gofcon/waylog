<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
      <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
        <UIcon name="i-lucide-navigation" class="text-teal-500" />
        <span>저장된 위치 & 지오펜스</span>
      </h2>
      <p class="text-xs text-slate-500 mt-0.5">
        GPS 위도·경도 기준으로 저장된 위치명과 반경(지오펜스)을 관리합니다. 표시명이나 반경을 수정해 저장하면 출처가 <strong>커스텀</strong>으로 고정됩니다.
      </p>
    </div>

    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4 text-xs">
      <!-- 로컬 DB 저장된 위치 및 외부 장소 가져오기 -->
      <div class="space-y-3.5">
        <!-- 외부 장소 가져오기 (네이버 / 구글 지도 링크 & 파일) -->
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <div class="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xs">
                <UIcon name="i-lucide-map-pin-plus" />
              </div>
              <span class="text-xs font-bold text-slate-800 dark:text-slate-200">
                외부 지도 장소 가져오기 (Import)
              </span>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                네이버 MY플레이스 폴더 / 개별 장소 / 구글 지도 / 파일
              </span>
            </div>

            <div class="flex items-center gap-2">
              <input
                ref="fileInputRef"
                type="file"
                accept=".json,.csv,.geojson"
                class="hidden"
                @change="handleFileUpload"
              />
              <UButton
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-file-up"
                :loading="isImportingFile"
                @click="triggerFileInput"
                title="구글 테이크아웃(저장된 장소.json) 또는 CSV 파일 업로드"
              >
                Google Takeout / CSV 파일
              </UButton>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div class="relative flex-1">
              <UIcon name="i-lucide-link-2" class="absolute left-3 top-2.5 text-slate-400 text-xs" />
              <input
                type="text"
                v-model="importUrlInput"
                @paste="handleImportUrlPaste"
                @keyup.enter="importPlacesFromUrl"
                placeholder="네이버 지도 공유 문구/링크(naver.me) 또는 구글 지도 링크를 붙여넣으세요..."
                class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
            <UButton
              size="xs"
              color="primary"
              icon="i-lucide-download-cloud"
              :loading="isImportingUrl"
              :disabled="!importUrlInput.trim()"
              @click="importPlacesFromUrl"
            >
              장소 가져오기
            </UButton>
          </div>

          <p class="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <UIcon name="i-lucide-info" class="text-xs text-primary-500 shrink-0" />
            <span>
              <strong>네이버 지도 팁:</strong> 네이버 지도 앱 &gt; <strong>[MY플레이스 &gt; 저장]</strong>에서 폴더 우측의 <strong>[공유] ➡️ [링크 복사]</strong>를 붙여넣으면 해당 폴더의 모든 장소가 한 번에 등록됩니다.
            </span>
          </p>
        </div>

        <!-- 검색 및 필터 바 -->
        <div class="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 text-xs">
          <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <div class="relative flex-1 max-w-sm">
              <UIcon name="i-lucide-search" class="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
              <input
                type="text"
                v-model="cacheSearchQuery"
                placeholder="장소명 또는 주소 검색..."
                class="w-full h-7 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg pl-8 pr-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>

            <div class="relative group/sourcefilter">
              <select
                v-model="cacheSourceFilter"
                @change="cacheCurrentPage = 1"
                aria-label="출처 필터"
                class="h-7 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-primary-500 cursor-pointer"
              >
                <option v-for="src in sourceFilterOptions" :key="src.id" :value="src.id">
                  {{ src.label }}
                </option>
              </select>
              <div
                role="tooltip"
                class="pointer-events-none absolute bottom-full left-0 mb-2 w-56 rounded-xl bg-slate-900 dark:bg-slate-800 text-white px-3 py-2 text-[11px] leading-relaxed shadow-lg border border-slate-700/80 opacity-0 invisible group-hover/sourcefilter:opacity-100 group-hover/sourcefilter:visible transition-all duration-150 z-30"
              >
                <p class="font-bold text-teal-300 mb-0.5">저장된 위치 출처 필터</p>
                <p class="text-slate-200">
                  커스텀·네이버·카카오·구글·OSM 등 위치 출처별로 목록을 필터링합니다.
                </p>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <div class="relative group/regeocode">
              <UButton
                size="xs"
                color="primary"
                variant="outline"
                icon="i-lucide-map-pinned"
                class="h-7"
                :loading="isReGeocoding"
                @click="runReGeocode"
              >
                <span>장소명 일괄 반영</span>
              </UButton>
              <div
                role="tooltip"
                class="pointer-events-none absolute bottom-full right-0 sm:left-1/2 sm:-translate-x-1/2 mb-2 w-72 rounded-xl bg-slate-900 dark:bg-slate-800 text-white px-3 py-2.5 text-[11px] leading-relaxed shadow-lg border border-slate-700/80 opacity-0 invisible group-hover/regeocode:opacity-100 group-hover/regeocode:visible group-focus-within/regeocode:opacity-100 group-focus-within/regeocode:visible transition-all duration-150 z-30"
              >
                <p class="font-bold text-teal-300 mb-1">기존 타임라인 장소명 일괄 반영</p>
                <p class="text-slate-200">
                  과거 타임라인의 방문 기록들을 현재 <strong>저장된 위치</strong>(커스텀·반경 포함) 기준으로 한꺼번에 갱신합니다. 이동/경로 노드와 개별 수정 제목은 보호됩니다.
                </p>
              </div>
            </div>

            <UButton
              size="xs"
              color="error"
              variant="outline"
              icon="i-lucide-trash-2"
              class="h-7"
              :disabled="selectedCacheKeys.length === 0"
              :loading="isDeletingSelectedCache"
              @click="deleteSelectedCacheRows"
              title="선택한 장소들을 저장된 위치에서 삭제"
            >
              <span>선택 {{ selectedCacheKeys.length > 0 ? selectedCacheKeys.length + '개 ' : '' }}삭제</span>
            </UButton>

            <UButton
              size="xs"
              color="primary"
              variant="solid"
              icon="i-lucide-download"
              class="h-7"
              :disabled="selectedCacheKeys.length === 0"
              @click="exportSelectedCacheToOwnTracks"
              title="선택한 장소들을 스마트폰 OwnTracks 지오펜스(Regions) 가져오기 파일(.otrw)로 다운로드"
            >
              <span>내보내기</span>
            </UButton>

            <select
              v-model.number="cachePageLimit"
              class="h-7 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-primary-500 cursor-pointer"
            >
              <option :value="10">10개씩</option>
              <option :value="25">25개씩</option>
              <option :value="50">50개씩</option>
              <option :value="100">100개씩</option>
            </select>
          </div>
        </div>

        <div
          v-if="reGeocodeMsg"
          class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-900 text-xs font-medium"
        >
          <span>{{ reGeocodeMsg }}</span>
          <button
            type="button"
            @click="reGeocodeMsg = ''"
            class="text-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-200 shrink-0 cursor-pointer"
            aria-label="결과 메시지 닫기"
          >
            <UIcon name="i-lucide-x" class="text-sm" />
          </button>
        </div>

        <!-- 저장된 위치 테이블 -->
        <div class="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table class="w-full text-left text-xs divide-y divide-slate-200 dark:divide-slate-800">
            <thead class="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 font-semibold">
              <tr>
                <th class="p-3 w-10 text-center">
                  <input
                    type="checkbox"
                    :checked="isAllCacheSelected"
                    @change="toggleAllCacheSelection"
                    class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                  />
                </th>
                <th class="p-3 min-w-[220px]">표시명 (지오펜스 이름 / 수정 가능)</th>
                <th class="p-3 min-w-[260px]">상세 도로명 주소</th>
                <th class="p-3 w-32">좌표 (위도, 경도)</th>
                <th class="p-3 w-24 text-center">반경 (m)</th>
                <th class="p-3 w-20 text-center">출처</th>
                <th class="p-3 w-20 text-center">관리</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-900">
              <tr v-if="isCacheLoading">
                <td colspan="7" class="p-8 text-center text-slate-400">
                  <UIcon name="i-lucide-loader" class="animate-spin text-xl inline-block mb-1" />
                  <p>저장된 위치 목록을 불러오는 중...</p>
                </td>
              </tr>
              <tr v-else-if="!cacheTableData?.list || cacheTableData.list.length === 0">
                <td colspan="7" class="p-8 text-center text-slate-400">
                  <UIcon name="i-lucide-map-pin-off" class="text-2xl inline-block mb-1 text-slate-300 dark:text-slate-600" />
                  <p>검색 조건에 일치하는 저장된 위치가 없습니다.</p>
                </td>
              </tr>
              <tr
                v-else
                v-for="row in cacheTableData.list"
                :key="row.coord_key"
                :class="[
                  'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors',
                  selectedCacheKeys.includes(row.coord_key) ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                ]"
              >
                <td class="p-3 text-center">
                  <input
                    type="checkbox"
                    :checked="selectedCacheKeys.includes(row.coord_key)"
                    @change="toggleSelectCacheRow(row.coord_key)"
                    class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                  />
                </td>

                <td class="p-3">
                  <div class="flex items-center gap-1.5">
                    <input
                      type="text"
                      :value="getRowEditTitle(row.coord_key, row.title)"
                      @input="setRowEditTitle(row.coord_key, ($event.target as HTMLInputElement).value)"
                      placeholder="지오펜스 표시명 입력..."
                      class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                    />
                  </div>
                </td>

                <td class="p-3">
                  <p class="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[280px]" :title="row.address">
                    {{ row.address || '주소 정보 없음' }}
                  </p>
                </td>

                <td class="p-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  <span class="inline-flex items-center gap-1" :title="`위도: ${row.lat}, 경도: ${row.lng}`">
                    <UIcon name="i-lucide-navigation" class="text-[10px] text-slate-400" />
                    {{ row.lat.toFixed(4) }}, {{ row.lng.toFixed(4) }}
                  </span>
                </td>

                <td class="p-3 text-center">
                  <input
                    type="number"
                    min="10"
                    max="1000"
                    step="10"
                    :value="getRowRadius(row.coord_key, row.radius)"
                    @input="setRowRadius(row.coord_key, parseInt(($event.target as HTMLInputElement).value, 10) || DEFAULT_RADIUS_METERS)"
                    class="w-16 text-center bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                    title="지오펜스 매칭 및 OwnTracks 내보내기 반경 (10~1000m, 기본 30m)"
                  />
                </td>

                <td class="p-3 text-center whitespace-nowrap">
                  <span
                    v-if="row.source === 'custom'"
                    class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800"
                  >
                    커스텀
                  </span>
                  <span
                    v-else-if="row.source === 'naver'"
                    class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                  >
                    네이버
                  </span>
                  <span
                    v-else-if="row.source === 'google'"
                    class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                  >
                    구글
                  </span>
                  <span
                    v-else-if="row.source === 'kakao'"
                    class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                  >
                    카카오
                  </span>
                  <span
                    v-else
                    class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                  >
                    {{ row.source ? row.source.toUpperCase() : '기타' }}
                  </span>
                </td>

                <td class="p-3 text-center whitespace-nowrap">
                  <div class="flex items-center justify-center gap-1">
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-save"
                      :loading="cacheSavingKey === row.coord_key"
                      @click="saveCacheTitle(row)"
                      title="변경된 표시명과 반경을 저장된 위치(커스텀)로 영구 저장"
                    />
                    <UButton
                      size="xs"
                      color="error"
                      variant="ghost"
                      icon="i-lucide-trash"
                      @click="deleteSingleCacheRow(row)"
                      title="이 항목을 저장된 위치에서 삭제"
                    />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 하단 페이지네이션 컨트롤 -->
        <div v-if="cacheTableData && cacheTableData.totalPages > 1" class="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
          <span class="text-slate-400 text-[11px]">
            총 {{ cacheTableData.total }}개 중 {{ (cacheTableData.page - 1) * cacheTableData.limit + 1 }} ~ {{ Math.min(cacheTableData.page * cacheTableData.limit, cacheTableData.total) }}번째 표시
          </span>

          <div class="flex items-center gap-1.5">
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-chevron-left"
              :disabled="cacheTableData.page <= 1"
              @click="cacheCurrentPage--"
            >
              이전
            </UButton>
            <span class="px-2 font-mono font-semibold text-slate-700 dark:text-slate-200">
              {{ cacheTableData.page }} / {{ cacheTableData.totalPages }}
            </span>
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-chevron-right"
              :disabled="cacheTableData.page >= cacheTableData.totalPages"
              @click="cacheCurrentPage++"
            >
              다음
            </UButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { LocationCacheItem, LocationCachePageResponse, LocationCacheStats } from '#shared/types/domain';
import { getTodayKst } from '#shared/utils/date';

const { notifySuccess, notifyError, notifyWarning, confirmAction } = useAppFeedback();

const DEFAULT_RADIUS_METERS = 30;

const sourceFilterOptions = [
  { id: 'all', label: '전체' },
  { id: 'custom', label: '커스텀' },
  { id: 'naver', label: '네이버' },
  { id: 'kakao', label: '카카오' },
  { id: 'google', label: '구글' },
  { id: 'osm', label: 'OSM' }
];

const isReGeocoding = ref(false);
const reGeocodeMsg = ref('');

const { refresh: refreshCacheStats } = await useFetch<LocationCacheStats>('/api/settings/cache-stats');

const cacheSearchQuery = ref('');
const cacheSourceFilter = ref('all');
const cacheCurrentPage = ref(1);
const cachePageLimit = ref(25);
const selectedCacheKeys = ref<string[]>([]);
const cacheSavingKey = ref<string | null>(null);

const importUrlInput = ref('');
const isImportingUrl = ref(false);
const isImportingFile = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);
const isDeletingSelectedCache = ref(false);

const { data: cacheTableData, pending: isCacheLoading, refresh: refreshCacheTable } = await useFetch<LocationCachePageResponse>(
  () => '/api/settings/location-cache',
  {
    query: {
      search: cacheSearchQuery,
      source: cacheSourceFilter,
      page: cacheCurrentPage,
      limit: cachePageLimit
    },
    watch: [cacheSearchQuery, cacheSourceFilter, cacheCurrentPage, cachePageLimit]
  }
);

const cachedItemMap = new Map<string, LocationCacheItem>();
const editableCacheRows = ref<Map<string, { editTitle: string; radius: number }>>(new Map());

watch(() => cacheTableData.value?.list, (newList) => {
  if (newList) {
    for (const item of newList) {
      cachedItemMap.set(item.coord_key, item);
      if (!editableCacheRows.value.has(item.coord_key)) {
        editableCacheRows.value.set(item.coord_key, {
          editTitle: item.title || '',
          radius: item.radius ?? DEFAULT_RADIUS_METERS
        });
      }
    }
  }
}, { immediate: true });

const getErrorMessage = (err: unknown): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || '알 수 없는 오류';
};

const getRowEditTitle = (key: string, fallback: string) => {
  return editableCacheRows.value.get(key)?.editTitle ?? fallback;
};

const setRowEditTitle = (key: string, val: string) => {
  const current = editableCacheRows.value.get(key) || { editTitle: '', radius: DEFAULT_RADIUS_METERS };
  current.editTitle = val;
  editableCacheRows.value.set(key, current);
};

const getRowRadius = (key: string, fallback?: number) => {
  return editableCacheRows.value.get(key)?.radius ?? fallback ?? DEFAULT_RADIUS_METERS;
};

const setRowRadius = (key: string, val: number) => {
  const current = editableCacheRows.value.get(key) || { editTitle: '', radius: DEFAULT_RADIUS_METERS };
  current.radius = val;
  editableCacheRows.value.set(key, current);
};

const triggerFileInput = () => {
  fileInputRef.value?.click();
};

const handleFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;

  isImportingFile.value = true;
  try {
    const text = await file.text();
    const res = await $fetch<{
      success: boolean;
      message: string;
      folderName: string;
      count: number;
      places: { coord_key: string }[];
    }>('/api/settings/import-places', {
      method: 'POST',
      body: {
        fileContent: text,
        fileName: file.name
      }
    });

    notifySuccess(`[${res.folderName}] 가져오기 완료`, res.message);
    await refreshCacheStats();
    await refreshCacheTable();

    if (res.places && res.places.length > 0) {
      const newKeys = res.places.map(p => p.coord_key);
      selectedCacheKeys.value = Array.from(new Set([...selectedCacheKeys.value, ...newKeys]));
    }
  } catch (err) {
    notifyError('파일 가져오기 실패', getErrorMessage(err));
  } finally {
    isImportingFile.value = false;
    if (target) target.value = '';
  }
};

const handleImportUrlPaste = (event: ClipboardEvent) => {
  const pasted = event.clipboardData?.getData('text') || '';
  if (!pasted) return;
  const match = pasted.match(/https?:\/\/[^\s<>"'\]})]+/i);
  if (match && pasted.trim() !== match[0]) {
    event.preventDefault();
    importUrlInput.value = match[0].replace(/[.,;:!?)\]]+$/, '');
  }
};

const importPlacesFromUrl = async () => {
  const url = importUrlInput.value.trim();
  if (!url) {
    notifyWarning('링크 입력 필요', '네이버 지도 또는 구글 지도 링크를 입력해주세요.');
    return;
  }

  isImportingUrl.value = true;
  try {
    const res = await $fetch<{
      success: boolean;
      message: string;
      folderName: string;
      places: { coord_key: string }[];
    }>('/api/settings/import-places', {
      method: 'POST',
      body: { url }
    });

    notifySuccess(`[${res.folderName}] 가져오기 완료`, res.message);
    importUrlInput.value = '';
    await refreshCacheStats();
    await refreshCacheTable();

    if (res.places && res.places.length > 0) {
      const newKeys = res.places.map(p => p.coord_key);
      selectedCacheKeys.value = Array.from(new Set([...selectedCacheKeys.value, ...newKeys]));
    }
  } catch (err) {
    notifyError('장소 가져오기 실패', getErrorMessage(err));
  } finally {
    isImportingUrl.value = false;
  }
};

const saveCacheTitle = async (row: LocationCacheItem) => {
  const newTitle = getRowEditTitle(row.coord_key, row.title).trim();
  if (!newTitle) {
    notifyWarning('표시명 입력 필요', '표시명을 입력해주세요.');
    return;
  }
  const rawRadius = getRowRadius(row.coord_key, row.radius);
  const clampedRadius = Math.max(10, Math.min(1000, Math.round(Number(rawRadius) || DEFAULT_RADIUS_METERS)));

  cacheSavingKey.value = row.coord_key;
  try {
    const res = await $fetch<{
      success: boolean;
      title: string;
      radius: number;
      source: string;
      message?: string;
    }>('/api/settings/location-cache', {
      method: 'PUT',
      body: {
        coord_key: row.coord_key,
        title: newTitle,
        radius: clampedRadius
      }
    });
    row.title = res.title || newTitle;
    row.radius = res.radius ?? clampedRadius;
    row.source = res.source || 'custom';
    editableCacheRows.value.set(row.coord_key, {
      editTitle: row.title,
      radius: row.radius
    });
    notifySuccess(
      '저장된 위치 수정 완료',
      `"${row.title}" (반경 ${row.radius}m) 항목이 커스텀으로 저장되었습니다.`
    );
    await refreshCacheStats();
  } catch (err) {
    notifyError('저장 실패', getErrorMessage(err));
  } finally {
    cacheSavingKey.value = null;
  }
};

const deleteSelectedCacheRows = async () => {
  if (selectedCacheKeys.value.length === 0) return;
  const count = selectedCacheKeys.value.length;
  const ok = await confirmAction({
    title: '저장된 위치 일괄 삭제',
    message: `선택하신 ${count}개의 저장된 위치 항목을 정말 삭제하시겠습니까?`,
    confirmLabel: '삭제',
    destructive: true
  });
  if (!ok) return;

  isDeletingSelectedCache.value = true;
  try {
    const res = await $fetch<{ success: boolean; deletedCount: number; message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { coord_keys: selectedCacheKeys.value }
    });
    notifySuccess('저장된 위치 삭제 완료', res.message);
    selectedCacheKeys.value = [];
    await refreshCacheStats();
    await refreshCacheTable();
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err));
  } finally {
    isDeletingSelectedCache.value = false;
  }
};

const deleteSingleCacheRow = async (row: LocationCacheItem) => {
  const title = getRowEditTitle(row.coord_key, row.title);
  const ok = await confirmAction({
    title: '저장된 위치 삭제',
    message: `"${title}" 항목을 저장된 위치에서 삭제하시겠습니까?`,
    confirmLabel: '삭제',
    destructive: true
  });
  if (!ok) return;

  try {
    const res = await $fetch<{ success: boolean; deletedCount: number; message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { coord_key: row.coord_key }
    });
    notifySuccess('저장된 위치 삭제 완료', res.message);
    selectedCacheKeys.value = selectedCacheKeys.value.filter(k => k !== row.coord_key);
    await refreshCacheStats();
    await refreshCacheTable();
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err));
  }
};

const isAllCacheSelected = computed(() => {
  const list = cacheTableData.value?.list || [];
  if (list.length === 0) return false;
  return list.every(item => selectedCacheKeys.value.includes(item.coord_key));
});

const toggleAllCacheSelection = () => {
  const list = cacheTableData.value?.list || [];
  if (isAllCacheSelected.value) {
    selectedCacheKeys.value = selectedCacheKeys.value.filter(
      k => !list.some(item => item.coord_key === k)
    );
  } else {
    const keysToAdd = list.map(item => item.coord_key);
    selectedCacheKeys.value = Array.from(new Set([...selectedCacheKeys.value, ...keysToAdd]));
  }
};

const toggleSelectCacheRow = (key: string) => {
  const idx = selectedCacheKeys.value.indexOf(key);
  if (idx > -1) {
    selectedCacheKeys.value.splice(idx, 1);
  } else {
    selectedCacheKeys.value.push(key);
  }
};

const exportSelectedCacheToOwnTracks = () => {
  if (selectedCacheKeys.value.length === 0) {
    notifyWarning('선택 항목 없음', '내보낼 장소를 1개 이상 선택해주세요.');
    return;
  }

  const selectedItems: LocationCacheItem[] = [];
  for (const key of selectedCacheKeys.value) {
    const item = cachedItemMap.get(key) || cacheTableData.value?.list?.find(r => r.coord_key === key);
    if (item && item.lat && item.lng) {
      selectedItems.push(item);
    }
  }

  if (selectedItems.length === 0) {
    notifyWarning('좌표 없음', '선택한 항목 중 유효한 GPS 좌표를 찾지 못했습니다.');
    return;
  }

  const waypoints = selectedItems.map(item => {
    const lat = Number(item.lat);
    const lng = Number(item.lng);
    const tsSource = item.updated_at || item.created_at;
    const tst = (tsSource ? Math.floor(new Date(tsSource).getTime() / 1000) : 0) || Math.floor(Date.now() / 1000);
    const title = getRowEditTitle(item.coord_key, item.title).trim() || item.title || '지오펜스 장소';
    const rad = getRowRadius(item.coord_key, item.radius) || DEFAULT_RADIUS_METERS;

    return {
      _type: 'waypoint',
      tst,
      lat,
      lon: lng,
      rad,
      desc: title
    };
  });

  const payload = {
    _type: 'waypoints',
    waypoints
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const today = getTodayKst();
  a.download = `owntracks_regions_${today}.otrw`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  notifySuccess(
    'OwnTracks 지오펜스 내보내기 완료',
    `${waypoints.length}개 장소가 owntracks_regions_${today}.otrw 파일로 다운로드되었습니다.`
  );
};

const runReGeocode = async () => {
  isReGeocoding.value = true;
  reGeocodeMsg.value = '저장된 위치 기준으로 타임라인 장소명을 일괄 반영 중입니다...';
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/sync/re-geocode', {
      method: 'POST'
    });
    reGeocodeMsg.value = res.message;
    await refreshCacheStats();
    await refreshCacheTable();
    notifySuccess('장소명 일괄 반영 완료', res.message);
  } catch (err) {
    notifyError('장소명 반영 오류', getErrorMessage(err));
  } finally {
    isReGeocoding.value = false;
  }
};
</script>

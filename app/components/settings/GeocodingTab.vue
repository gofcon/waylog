<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
      <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
        <UIcon name="i-lucide-navigation" class="text-teal-500" />
        <span>위치 주소 & 가게명 매핑 (역지오코딩)</span>
      </h2>
      <p class="text-xs text-slate-500 mt-0.5">
        GPS 좌표를 실제 도로명 주소 및 국내 상호명(가게/건물 이름)으로 자동 변환합니다.
      </p>
    </div>

    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4 text-xs">
      <!-- 일괄 변환 실행 -->
      <div class="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
        <div>
          <p class="font-semibold text-slate-700 dark:text-slate-200">기존 타임라인 장소명 일괄 변환</p>
          <p class="text-slate-400 text-[11px] mt-0.5">DB에 저장된 모든 '방문 장소' 좌표를 주소 및 상호명으로 일괄 변환합니다.</p>
        </div>
        <UButton
          size="sm"
          color="primary"
          variant="outline"
          icon="i-lucide-map-pinned"
          :loading="isReGeocoding"
          @click="runReGeocode"
        >
          장소명 일괄 변환 실행
        </UButton>
      </div>

      <div v-if="reGeocodeMsg" class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
        {{ reGeocodeMsg }}
      </div>

      <!-- 로컬 DB 위치 캐시 및 외부 장소 가져오기 -->
      <div class="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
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
                @keyup.enter="importPlacesFromUrl"
                placeholder="네이버 지도 공유 링크(naver.me) 또는 구글 지도 링크를 붙여넣으세요..."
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
              <UIcon name="i-lucide-search" class="absolute left-3 top-2.5 text-slate-400 text-xs" />
              <input
                type="text"
                v-model="cacheSearchQuery"
                placeholder="장소명 또는 주소 검색..."
                class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>

            <div class="flex items-center gap-1 bg-white dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px]">
              <button
                type="button"
                v-for="src in sourceFilterOptions"
                :key="src.id"
                @click="cacheSourceFilter = src.id; cacheCurrentPage = 1"
                :class="[
                  'px-2.5 py-1 rounded-md font-medium transition-colors',
                  cacheSourceFilter === src.id
                    ? 'bg-primary-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                ]"
              >
                {{ src.label }}
              </button>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <UButton
              size="xs"
              color="error"
              variant="outline"
              icon="i-lucide-trash-2"
              :disabled="selectedCacheKeys.length === 0"
              :loading="isDeletingSelectedCache"
              @click="deleteSelectedCacheRows"
              title="선택한 장소들을 위치 캐시에서 삭제"
            >
              <span>선택 {{ selectedCacheKeys.length > 0 ? selectedCacheKeys.length + '개 ' : '' }}삭제</span>
            </UButton>

            <UButton
              size="xs"
              color="primary"
              variant="solid"
              icon="i-lucide-download"
              :disabled="selectedCacheKeys.length === 0"
              @click="exportSelectedCacheToOwnTracks"
              title="선택한 장소들을 스마트폰 OwnTracks 지오펜스(Regions) 가져오기 파일(.otrw)로 다운로드"
            >
              <span>내보내기</span>
            </UButton>

            <select
              v-model.number="cachePageLimit"
              class="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option :value="10">10개씩</option>
              <option :value="25">25개씩</option>
              <option :value="50">50개씩</option>
              <option :value="100">100개씩</option>
            </select>
          </div>
        </div>

        <!-- 위치 캐시 테이블 -->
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
                  <p>위치 캐시 목록을 불러오는 중...</p>
                </td>
              </tr>
              <tr v-else-if="!cacheTableData?.list || cacheTableData.list.length === 0">
                <td colspan="7" class="p-8 text-center text-slate-400">
                  <UIcon name="i-lucide-map-pin-off" class="text-2xl inline-block mb-1 text-slate-300 dark:text-slate-600" />
                  <p>검색 조건에 일치하는 위치 캐시가 없습니다.</p>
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
                    min="30"
                    max="1000"
                    step="10"
                    :value="getRowRadius(row.coord_key)"
                    @input="setRowRadius(row.coord_key, parseInt(($event.target as HTMLInputElement).value, 10) || 100)"
                    class="w-16 text-center bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                    title="OwnTracks 지오펜스 반경 (m 단위)"
                  />
                </td>

                <td class="p-3 text-center whitespace-nowrap">
                  <span
                    v-if="row.source === 'naver'"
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
                      title="변경된 표시명을 DB 위치 캐시에 영구 저장"
                    />
                    <UButton
                      size="xs"
                      color="error"
                      variant="ghost"
                      icon="i-lucide-trash"
                      @click="deleteSingleCacheRow(row)"
                      title="이 항목을 위치 캐시에서 삭제"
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

const sourceFilterOptions = [
  { id: 'all', label: '전체' },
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
          radius: 100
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
  const current = editableCacheRows.value.get(key) || { editTitle: '', radius: 100 };
  current.editTitle = val;
  editableCacheRows.value.set(key, current);
};

const getRowRadius = (key: string) => {
  return editableCacheRows.value.get(key)?.radius ?? 100;
};

const setRowRadius = (key: string, val: number) => {
  const current = editableCacheRows.value.get(key) || { editTitle: '', radius: 100 };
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
  cacheSavingKey.value = row.coord_key;
  try {
    await $fetch('/api/settings/location-cache', {
      method: 'PUT',
      body: {
        coord_key: row.coord_key,
        title: newTitle
      }
    });
    row.title = newTitle;
    notifySuccess('표시명 저장 완료', `"${newTitle}" 표시명이 DB 위치 캐시에 저장되었습니다.`);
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
    title: '위치 캐시 일괄 삭제',
    message: `선택하신 ${count}개의 위치 캐시 항목을 정말 삭제하시겠습니까?`,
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
    notifySuccess('위치 캐시 삭제 완료', res.message);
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
    title: '위치 캐시 삭제',
    message: `"${title}" 항목을 위치 캐시에서 삭제하시겠습니까?`,
    confirmLabel: '삭제',
    destructive: true
  });
  if (!ok) return;

  try {
    const res = await $fetch<{ success: boolean; deletedCount: number; message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { coord_key: row.coord_key }
    });
    notifySuccess('위치 캐시 삭제 완료', res.message);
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
    const rad = getRowRadius(item.coord_key) || 100;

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
  reGeocodeMsg.value = '좌표 역지오코딩 변환을 진행 중입니다...';
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/sync/re-geocode', {
      method: 'POST'
    });
    reGeocodeMsg.value = res.message;
    await refreshCacheStats();
    notifySuccess('장소명 일괄 변환 완료', res.message);
  } catch (err) {
    notifyError('장소명 변환 오류', getErrorMessage(err));
  } finally {
    isReGeocoding.value = false;
  }
};
</script>

<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <UIcon name="i-lucide-navigation" class="text-teal-500" />
          <span>저장된 위치 & 지오펜스</span>
        </h2>
        <span
          v-if="isAdmin"
          class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
          title="user.admin_yn = 'Y' 관리자 계정으로 시스템 공용 위치를 관리합니다"
        >
          관리자 · 시스템 공용 관리
        </span>
        <span
          v-else-if="isAuthenticated"
          class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800"
          title="시스템 공용 위치와 반경이 겹칠 때 본인의 개인 커스텀 위치가 최우선으로 적용됩니다"
        >
          개인 커스텀 우선 적용
        </span>
      </div>
      <p class="text-xs text-slate-500 mt-0.5">
        GPS 위도·경도 기준으로 저장된 위치명과 반경(지오펜스)을 관리합니다. 시스템 공용 위치와 반경이 겹치면 <strong>내 커스텀</strong> 위치가 최우선으로 적용됩니다.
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

            <div v-if="isAuthenticated && !isAdmin" class="relative group/scopefilter">
              <select
                v-model="cacheScopeFilter"
                @change="cacheCurrentPage = 1"
                aria-label="범위 필터"
                class="h-7 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-primary-500 cursor-pointer"
              >
                <option value="all">전체 범위</option>
                <option value="personal">내 커스텀</option>
                <option value="system">시스템 공용</option>
              </select>
              <div
                role="tooltip"
                class="pointer-events-none absolute bottom-full left-0 mb-2 w-60 rounded-xl bg-slate-900 dark:bg-slate-800 text-white px-3 py-2 text-[11px] leading-relaxed shadow-lg border border-slate-700/80 opacity-0 invisible group-hover/scopefilter:opacity-100 group-hover/scopefilter:visible transition-all duration-150 z-30"
              >
                <p class="font-bold text-violet-300 mb-0.5">개인 / 시스템 범위 필터</p>
                <p class="text-slate-200">
                  나에게만 우선 적용되는 <strong>내 커스텀</strong>과 전체 공용 <strong>시스템</strong> 위치를 구분해 조회합니다.
                </p>
              </div>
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
            <!-- 테이블 / 지도 보기 전환 토글 -->
            <div class="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 h-7">
              <button
                type="button"
                @click="viewMode = 'table'"
                :class="[
                  'inline-flex items-center gap-1 px-2 h-6 rounded-md text-[11px] font-semibold transition-all cursor-pointer',
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                ]"
                title="테이블 트리 형태로 조회·일괄 관리"
              >
                <UIcon name="i-lucide-table-2" class="text-xs" />
                <span>테이블</span>
              </button>
              <button
                type="button"
                @click="switchToMapView()"
                :class="[
                  'inline-flex items-center gap-1 px-2 h-6 rounded-md text-[11px] font-semibold transition-all cursor-pointer',
                  viewMode === 'map'
                    ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                ]"
                title="지도 위에서 핀 드래그·반경 원 크기를 보며 직관적으로 편집"
              >
                <UIcon name="i-lucide-map" class="text-xs" />
                <span>지도</span>
              </button>
            </div>

            <UButton
              v-if="viewMode === 'table' && hasAnyGroupedRows"
              size="xs"
              color="neutral"
              variant="ghost"
              :icon="areAllGroupsExpanded ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down'"
              class="h-7"
              @click="toggleExpandAllGroups"
              title="반경이 겹치는 위치 트리를 모두 펼치거나 접습니다"
            >
              <span>{{ areAllGroupsExpanded ? '트리 접기' : '트리 펼치기' }}</span>
            </UButton>

            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-plus"
              class="h-7"
              @click="showManualAddForm = !showManualAddForm"
              title="세부 위도·경도·반경으로 저장된 위치를 직접 추가합니다 (ID 자동 채번)"
            >
              <span>위치 추가</span>
            </UButton>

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
              :disabled="selectedCacheIds.length === 0"
              :loading="isDeletingSelectedCache"
              @click="deleteSelectedCacheRows"
              title="선택한 장소들을 저장된 위치에서 삭제"
            >
              <span>선택 {{ selectedCacheIds.length > 0 ? selectedCacheIds.length + '개 ' : '' }}삭제</span>
            </UButton>

            <UButton
              size="xs"
              color="primary"
              variant="solid"
              icon="i-lucide-download"
              class="h-7"
              :disabled="selectedCacheIds.length === 0"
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

        <!-- 저장된 위치 직접 추가 폼 (순번 ID 자동 채번) -->
        <div
          v-if="showManualAddForm"
          class="p-3.5 rounded-xl bg-teal-50/50 dark:bg-teal-950/20 border border-teal-200/80 dark:border-teal-900 space-y-2.5 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-teal-800 dark:text-teal-200 flex items-center gap-1.5">
              <UIcon name="i-lucide-map-pin-plus" class="text-sm" />
              저장된 위치 직접 추가 (커스텀)
            </span>
            <span class="text-[11px] text-teal-700/80 dark:text-teal-300/80">
              순번 ID는 자동 채번 · 같은 좌표라도 상호명이 다르면 별도 저장
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
            <input
              type="text"
              v-model="manualForm.title"
              placeholder="표시명 (예: 1층 스타벅스) *"
              class="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-teal-500"
            />
            <input
              type="text"
              v-model="manualForm.address"
              placeholder="상세 주소 (선택)"
              class="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-teal-500"
            />
            <input
              type="number"
              step="0.00001"
              v-model="manualForm.lat"
              placeholder="위도 (예: 37.56654) *"
              class="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-teal-500"
            />
            <input
              type="number"
              step="0.00001"
              v-model="manualForm.lng"
              placeholder="경도 (예: 126.97801) *"
              class="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-teal-500"
            />
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <label class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">반경 (m):</label>
              <input
                type="number"
                min="10"
                max="1000"
                step="10"
                v-model.number="manualForm.radius"
                class="w-20 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
              <span class="text-[11px] text-slate-400">(10~1000m, 기본 30m)</span>
            </div>

            <div class="flex items-center gap-1.5">
              <UButton size="xs" color="neutral" variant="ghost" @click="showManualAddForm = false">
                취소
              </UButton>
              <UButton
                size="xs"
                color="primary"
                icon="i-lucide-check"
                :loading="isAddingManualLocation"
                @click="createManualLocation"
              >
                {{ isAdmin ? '시스템 공용 등록' : '내 커스텀 등록' }}
              </UButton>
            </div>
          </div>
        </div>

        <!-- 지도 편집 뷰 -->
        <div v-if="viewMode === 'map'">
          <ClientOnly>
            <SettingsLocationGeofenceMap
              :items="mapLocationsData?.list || []"
              :loading="isMapLoading"
              :is-admin="isAdmin"
              :focus-id="mapFocusId"
              @refresh="handleMapDataRefresh"
              @clear-focus="mapFocusId = null"
            />
            <template #fallback>
              <div class="h-[520px] bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-center text-xs text-slate-400">
                <UIcon name="i-lucide-loader" class="animate-spin text-lg mr-2" />
                <span>지도를 불러오는 중...</span>
              </div>
            </template>
          </ClientOnly>
        </div>

        <!-- 저장된 위치 테이블 -->
        <div v-else class="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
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
                <th class="p-3 w-14 text-center">ID</th>
                <th class="p-3 min-w-[210px]">표시명 (지오펜스 이름 / 수정 가능)</th>
                <th class="p-3 min-w-[240px]">상세 도로명 주소</th>
                <th class="p-3 w-36">좌표 (위도, 경도)</th>
                <th class="p-3 w-24 text-center">반경 (m)</th>
                <th class="p-3 w-28 text-center">구분 / 출처</th>
                <th class="p-3 w-24 text-center">관리</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-900">
              <tr v-if="isCacheLoading">
                <td colspan="8" class="p-8 text-center text-slate-400">
                  <UIcon name="i-lucide-loader" class="animate-spin text-xl inline-block mb-1" />
                  <p>저장된 위치 목록을 불러오는 중...</p>
                </td>
              </tr>
              <tr v-else-if="!cacheTableData?.list || cacheTableData.list.length === 0">
                <td colspan="8" class="p-8 text-center text-slate-400">
                  <UIcon name="i-lucide-map-pin-off" class="text-2xl inline-block mb-1 text-slate-300 dark:text-slate-600" />
                  <p>검색 조건에 일치하는 저장된 위치가 없습니다.</p>
                </td>
              </tr>
              <template
                v-else
                v-for="row in cacheTableData.list"
                :key="row.id"
              >
                <!-- 대표(부모) 위치 행 -->
                <tr
                  :class="[
                    'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors',
                    selectedCacheIds.includes(row.id) ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                  ]"
                >
                  <td class="p-3 text-center">
                    <input
                      type="checkbox"
                      :checked="selectedCacheIds.includes(row.id)"
                      @change="toggleSelectCacheRow(row.id)"
                      class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                    />
                  </td>

                  <td class="p-3 text-center font-mono text-[11px] text-slate-400 whitespace-nowrap">
                    #{{ row.id }}
                  </td>

                  <td class="p-3">
                    <div class="flex items-center gap-1.5">
                      <button
                        v-if="row.children && row.children.length > 0"
                        type="button"
                        @click="toggleGroupExpand(row.id)"
                        class="w-6 h-6 rounded-md flex items-center justify-center bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/60 shrink-0 cursor-pointer transition-colors"
                        :title="isGroupExpanded(row.id) ? '반경 내 인접 위치 접기' : `같은 반경 내 인접 위치 ${row.children.length}개 펼치기`"
                      >
                        <UIcon
                          :name="isGroupExpanded(row.id) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                          class="text-xs"
                        />
                      </button>

                      <input
                        type="text"
                        :value="getRowEditTitle(row.id, row.title)"
                        @input="setRowEditTitle(row.id, ($event.target as HTMLInputElement).value)"
                        placeholder="지오펜스 표시명 입력..."
                        class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                      />

                      <button
                        v-if="row.children && row.children.length > 0"
                        type="button"
                        @click="toggleGroupExpand(row.id)"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 whitespace-nowrap shrink-0 cursor-pointer hover:bg-teal-100 dark:hover:bg-teal-900/60"
                        :title="`반경 내 인접 위치 ${row.children.length}개 (클릭하여 펼치기/접기)`"
                      >
                        +{{ row.children.length }}
                      </button>
                    </div>
                  </td>

                  <td class="p-3">
                    <p class="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[260px]" :title="row.address">
                      {{ row.address || '주소 정보 없음' }}
                    </p>
                  </td>

                  <td class="p-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    <button
                      type="button"
                      @click="openLocationOnMap(row.id)"
                      class="inline-flex items-center gap-1 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer"
                      :title="`지도에서 위치·반경 보기 및 편집 (위도: ${row.lat}, 경도: ${row.lng})`"
                    >
                      <UIcon name="i-lucide-map-pin" class="text-[11px] text-teal-500" />
                      <span class="underline decoration-dotted underline-offset-2">{{ row.lat.toFixed(5) }}, {{ row.lng.toFixed(5) }}</span>
                    </button>
                  </td>

                  <td class="p-3 text-center">
                    <input
                      type="number"
                      min="10"
                      max="1000"
                      step="10"
                      :value="getRowRadius(row.id, row.radius)"
                      @input="setRowRadius(row.id, parseInt(($event.target as HTMLInputElement).value, 10) || DEFAULT_RADIUS_METERS)"
                      class="w-16 text-center bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                      title="지오펜스 매칭 및 OwnTracks 내보내기 반경 (10~1000m, 기본 30m)"
                    />
                  </td>

                  <td class="p-3 text-center whitespace-nowrap">
                    <span
                      v-if="isPersonalRow(row)"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800"
                      title="내 계정에만 최우선으로 적용되는 개인 커스텀 위치"
                    >
                      {{ getPersonalBadgeLabel(row) }}
                    </span>
                    <span
                      v-else-if="row.source === 'custom'"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
                      title="관리자가 등록한 시스템 공용 커스텀 위치"
                    >
                      시스템
                    </span>
                    <span
                      v-else-if="row.source === 'naver'"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                      title="시스템 공용 위치 (네이버 지도)"
                    >
                      네이버
                    </span>
                    <span
                      v-else-if="row.source === 'google'"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                      title="시스템 공용 위치 (구글 지도)"
                    >
                      구글
                    </span>
                    <span
                      v-else-if="row.source === 'kakao'"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                      title="시스템 공용 위치 (카카오 API)"
                    >
                      카카오
                    </span>
                    <span
                      v-else
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      title="시스템 공용 위치"
                    >
                      {{ row.source ? row.source.toUpperCase() : '기타' }}
                    </span>
                  </td>

                  <td class="p-3 text-center whitespace-nowrap">
                    <div class="flex items-center justify-center gap-0.5">
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="ghost"
                        icon="i-lucide-save"
                        :loading="cacheSavingId === row.id"
                        @click="saveCacheTitle(row)"
                        :title="getSaveButtonTooltip(row)"
                      />
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="ghost"
                        icon="i-lucide-copy-plus"
                        @click="prefillManualFromRow(row)"
                        title="이 좌표를 복사해 같은 위치/인접 장소 신규 추가"
                      />
                      <UButton
                        size="xs"
                        color="error"
                        variant="ghost"
                        icon="i-lucide-trash"
                        :disabled="!canDeleteRow(row)"
                        @click="deleteSingleCacheRow(row)"
                        :title="canDeleteRow(row) ? '이 항목을 저장된 위치에서 삭제' : '시스템 공용 위치는 관리자만 삭제할 수 있습니다'"
                      />
                    </div>
                  </td>
                </tr>

                <!-- 반경 내 인접(자식) 위치 트리 행 -->
                <tr
                  v-for="child in (row.children && isGroupExpanded(row.id) ? row.children : [])"
                  :key="child.id"
                  :class="[
                    'bg-slate-50/70 dark:bg-slate-800/35 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors',
                    selectedCacheIds.includes(child.id) ? 'bg-teal-50/50 dark:bg-teal-950/30' : ''
                  ]"
                >
                  <td class="p-2.5 text-center">
                    <input
                      type="checkbox"
                      :checked="selectedCacheIds.includes(child.id)"
                      @change="toggleSelectCacheRow(child.id)"
                      class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                    />
                  </td>

                  <td class="p-2.5 text-center font-mono text-[11px] text-slate-400 whitespace-nowrap">
                    #{{ child.id }}
                  </td>

                  <td class="p-2.5 pl-6">
                    <div class="flex items-center gap-1.5">
                      <span class="text-slate-300 dark:text-slate-600 font-mono select-none shrink-0">└</span>
                      <span
                        class="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
                        :title="`대표 위치(#${row.id})로부터 약 ${child.distance_from_parent ?? 0}m 거리`"
                      >
                        {{ child.distance_from_parent ?? 0 }}m
                      </span>
                      <input
                        type="text"
                        :value="getRowEditTitle(child.id, child.title)"
                        @input="setRowEditTitle(child.id, ($event.target as HTMLInputElement).value)"
                        placeholder="지오펜스 표시명 입력..."
                        class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-teal-500 transition-all"
                      />
                    </div>
                  </td>

                  <td class="p-2.5">
                    <p class="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]" :title="child.address">
                      {{ child.address || '주소 정보 없음' }}
                    </p>
                  </td>

                  <td class="p-2.5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                    <button
                      type="button"
                      @click="openLocationOnMap(child.id)"
                      class="inline-flex items-center gap-1 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer"
                      :title="`지도에서 위치·반경 보기 및 편집 (위도: ${child.lat}, 경도: ${child.lng})`"
                    >
                      <UIcon name="i-lucide-map-pin" class="text-[10px] text-teal-500" />
                      <span class="underline decoration-dotted underline-offset-2">{{ child.lat.toFixed(5) }}, {{ child.lng.toFixed(5) }}</span>
                    </button>
                  </td>

                  <td class="p-2.5 text-center">
                    <input
                      type="number"
                      min="10"
                      max="1000"
                      step="10"
                      :value="getRowRadius(child.id, child.radius)"
                      @input="setRowRadius(child.id, parseInt(($event.target as HTMLInputElement).value, 10) || DEFAULT_RADIUS_METERS)"
                      class="w-16 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                    />
                  </td>

                  <td class="p-2.5 text-center whitespace-nowrap">
                    <span
                      v-if="isPersonalRow(child)"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800"
                      title="내 계정에만 최우선으로 적용되는 개인 커스텀 위치"
                    >
                      {{ getPersonalBadgeLabel(child) }}
                    </span>
                    <span
                      v-else-if="child.source === 'custom'"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
                      title="관리자가 등록한 시스템 공용 커스텀 위치"
                    >
                      시스템
                    </span>
                    <span
                      v-else-if="child.source === 'naver'"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                      title="시스템 공용 위치 (네이버 지도)"
                    >
                      네이버
                    </span>
                    <span
                      v-else-if="child.source === 'google'"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                      title="시스템 공용 위치 (구글 지도)"
                    >
                      구글
                    </span>
                    <span
                      v-else-if="child.source === 'kakao'"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                      title="시스템 공용 위치 (카카오 API)"
                    >
                      카카오
                    </span>
                    <span
                      v-else
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      title="시스템 공용 위치"
                    >
                      {{ child.source ? child.source.toUpperCase() : '기타' }}
                    </span>
                  </td>

                  <td class="p-2.5 text-center whitespace-nowrap">
                    <div class="flex items-center justify-center gap-0.5">
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="ghost"
                        icon="i-lucide-save"
                        :loading="cacheSavingId === child.id"
                        @click="saveCacheTitle(child)"
                        :title="getSaveButtonTooltip(child)"
                      />
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="ghost"
                        icon="i-lucide-copy-plus"
                        @click="prefillManualFromRow(child)"
                        title="이 좌표를 복사해 같은 위치/인접 장소 신규 추가"
                      />
                      <UButton
                        size="xs"
                        color="error"
                        variant="ghost"
                        icon="i-lucide-trash"
                        :disabled="!canDeleteRow(child)"
                        @click="deleteSingleCacheRow(child)"
                        :title="canDeleteRow(child) ? '이 항목을 저장된 위치에서 삭제' : '시스템 공용 위치는 관리자만 삭제할 수 있습니다'"
                      />
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- 하단 페이지네이션 컨트롤 -->
        <div v-if="viewMode === 'table' && cacheTableData && cacheTableData.totalPages > 1" class="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
          <span class="text-slate-400 text-[11px]">
            총 {{ cacheTableData.total }}개 위치 ({{ cacheTableData.totalGroups ?? cacheTableData.total }}개 반경 그룹) 중
            {{ (cacheTableData.page - 1) * cacheTableData.limit + 1 }} ~ {{ Math.min(cacheTableData.page * cacheTableData.limit, cacheTableData.totalGroups ?? cacheTableData.total) }}그룹 표시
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
const cacheScopeFilter = ref<'all' | 'personal' | 'system'>('all');
const viewMode = ref<'table' | 'map'>('table');
const mapFocusId = ref<number | null>(null);
const cacheCurrentPage = ref(1);
const cachePageLimit = ref(25);
const selectedCacheIds = ref<number[]>([]);
const cacheSavingId = ref<number | null>(null);

const showManualAddForm = ref(false);
const isAddingManualLocation = ref(false);
const manualForm = reactive({
  title: '',
  address: '',
  lat: '' as string | number,
  lng: '' as string | number,
  radius: DEFAULT_RADIUS_METERS
});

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
      scope: cacheScopeFilter,
      page: cacheCurrentPage,
      limit: cachePageLimit
    },
    watch: [cacheSearchQuery, cacheSourceFilter, cacheScopeFilter, cacheCurrentPage, cachePageLimit]
  }
);

const {
  data: mapLocationsData,
  pending: isMapLoading,
  execute: fetchMapLocations
} = useFetch<LocationCachePageResponse>('/api/settings/location-cache', {
  immediate: false,
  query: {
    search: cacheSearchQuery,
    source: cacheSourceFilter,
    scope: cacheScopeFilter,
    grouped: 'false',
    limit: 'all'
  },
  watch: false
});

const switchToMapView = async (focusId?: number) => {
  if (focusId) mapFocusId.value = focusId;
  viewMode.value = 'map';
  await fetchMapLocations();
};

const openLocationOnMap = async (id: number) => {
  await switchToMapView(id);
};

const handleMapDataRefresh = async () => {
  await Promise.all([
    fetchMapLocations(),
    refreshCacheStats(),
    refreshCacheTable()
  ]);
};

watch([cacheSearchQuery, cacheSourceFilter, cacheScopeFilter], () => {
  if (viewMode.value === 'map') {
    fetchMapLocations();
  }
});

const isAdmin = computed(() => Boolean(cacheTableData.value?.isAdmin));
const isAuthenticated = computed(() => Boolean(cacheTableData.value?.isAuthenticated));

const isPersonalRow = (row: LocationCacheItem) => {
  if (row.scope === 'personal') return true;
  if (row.scope === 'system') return false;
  return row.owner_admin_yn === 'N';
};

const getPersonalBadgeLabel = (row: LocationCacheItem) => {
  if (!row.source || row.source === 'custom') return '내 커스텀';
  const sourceLabels: Record<string, string> = {
    naver: '내·네이버',
    google: '내·구글',
    kakao: '내·카카오',
    osm: '내·OSM',
    csv: '내·CSV',
    import: '내·가져오기'
  };
  return sourceLabels[row.source] || `내·${row.source.toUpperCase()}`;
};

const canDeleteRow = (row: LocationCacheItem) => {
  return isPersonalRow(row) || isAdmin.value;
};

const getSaveButtonTooltip = (row: LocationCacheItem) => {
  if (isPersonalRow(row)) return '내 개인 커스텀 위치 변경사항 저장';
  if (isAdmin.value) {
    return '관리자 권한으로 시스템 공용 원본을 직접 수정';
  }
  return '시스템 원본은 유지하고 내 개인 커스텀으로 최우선 저장';
};

const cachedItemMap = new Map<number, LocationCacheItem>();
const editableCacheRows = ref<Map<number, { editTitle: string; radius: number }>>(new Map());
const expandedGroupIds = ref<number[]>([]);

const registerEditableItem = (item: LocationCacheItem) => {
  cachedItemMap.set(item.id, item);
  if (!editableCacheRows.value.has(item.id)) {
    editableCacheRows.value.set(item.id, {
      editTitle: item.title || '',
      radius: item.radius ?? DEFAULT_RADIUS_METERS
    });
  }
};

watch(() => cacheTableData.value?.list, (newList) => {
  if (newList) {
    for (const item of newList) {
      registerEditableItem(item);
      if (item.children && item.children.length > 0) {
        for (const child of item.children) {
          registerEditableItem(child);
        }
      }
    }
  }
}, { immediate: true });

const isGroupExpanded = (id: number) => expandedGroupIds.value.includes(id);

const toggleGroupExpand = (id: number) => {
  const idx = expandedGroupIds.value.indexOf(id);
  if (idx > -1) {
    expandedGroupIds.value.splice(idx, 1);
  } else {
    expandedGroupIds.value.push(id);
  }
};

const groupedRowIdsOnPage = computed(() => {
  const list = cacheTableData.value?.list || [];
  return list.filter(item => item.children && item.children.length > 0).map(item => item.id);
});

const hasAnyGroupedRows = computed(() => groupedRowIdsOnPage.value.length > 0);

const areAllGroupsExpanded = computed(() => {
  if (groupedRowIdsOnPage.value.length === 0) return false;
  return groupedRowIdsOnPage.value.every(id => expandedGroupIds.value.includes(id));
});

const toggleExpandAllGroups = () => {
  if (areAllGroupsExpanded.value) {
    expandedGroupIds.value = expandedGroupIds.value.filter(id => !groupedRowIdsOnPage.value.includes(id));
  } else {
    expandedGroupIds.value = Array.from(new Set([...expandedGroupIds.value, ...groupedRowIdsOnPage.value]));
  }
};

const getErrorMessage = (err: unknown): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || '알 수 없는 오류';
};

const getRowEditTitle = (id: number, fallback: string) => {
  return editableCacheRows.value.get(id)?.editTitle ?? fallback;
};

const setRowEditTitle = (id: number, val: string) => {
  const current = editableCacheRows.value.get(id) || { editTitle: '', radius: DEFAULT_RADIUS_METERS };
  current.editTitle = val;
  editableCacheRows.value.set(id, current);
};

const getRowRadius = (id: number, fallback?: number) => {
  return editableCacheRows.value.get(id)?.radius ?? fallback ?? DEFAULT_RADIUS_METERS;
};

const setRowRadius = (id: number, val: number) => {
  const current = editableCacheRows.value.get(id) || { editTitle: '', radius: DEFAULT_RADIUS_METERS };
  current.radius = val;
  editableCacheRows.value.set(id, current);
};

const prefillManualFromRow = (row: LocationCacheItem) => {
  manualForm.title = '';
  manualForm.address = row.address || '';
  manualForm.lat = Number(row.lat.toFixed(6));
  manualForm.lng = Number(row.lng.toFixed(6));
  manualForm.radius = row.radius ?? DEFAULT_RADIUS_METERS;
  showManualAddForm.value = true;
};

const createManualLocation = async () => {
  const title = manualForm.title.trim();
  const lat = Number(manualForm.lat);
  const lng = Number(manualForm.lng);
  if (!title) {
    notifyWarning('표시명 입력 필요', '장소 표시명을 입력해주세요.');
    return;
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    notifyWarning('좌표 확인 필요', '유효한 위도와 경도 숫자를 입력해주세요.');
    return;
  }

  isAddingManualLocation.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string; item?: LocationCacheItem }>('/api/settings/location-cache', {
      method: 'POST',
      body: {
        title,
        address: manualForm.address.trim(),
        lat,
        lng,
        radius: manualForm.radius
      }
    });
    notifySuccess('저장된 위치 등록 완료', res.message);
    manualForm.title = '';
    manualForm.address = '';
    manualForm.lat = '';
    manualForm.lng = '';
    manualForm.radius = DEFAULT_RADIUS_METERS;
    showManualAddForm.value = false;
    cacheCurrentPage.value = 1;
    await refreshCacheStats();
    await refreshCacheTable();
  } catch (err) {
    notifyError('위치 등록 실패', getErrorMessage(err));
  } finally {
    isAddingManualLocation.value = false;
  }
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
      body: {
        url
      }
    });

    notifySuccess(`[${res.folderName}] 가져오기 완료`, res.message);
    importUrlInput.value = '';
    await refreshCacheStats();
    await refreshCacheTable();
  } catch (err) {
    notifyError('장소 가져오기 실패', getErrorMessage(err));
  } finally {
    isImportingUrl.value = false;
  }
};

const saveCacheTitle = async (row: LocationCacheItem) => {
  const newTitle = getRowEditTitle(row.id, row.title).trim();
  if (!newTitle) {
    notifyWarning('표시명 입력 필요', '표시명을 입력해주세요.');
    return;
  }
  const rawRadius = getRowRadius(row.id, row.radius);
  const clampedRadius = Math.max(10, Math.min(1000, Math.round(Number(rawRadius) || DEFAULT_RADIUS_METERS)));

  cacheSavingId.value = row.id;
  try {
    const res = await $fetch<{
      success: boolean;
      overridden?: boolean;
      id: number;
      title: string;
      radius: number;
      source: string;
      scope?: 'personal' | 'system';
      message?: string;
    }>('/api/settings/location-cache', {
      method: 'PUT',
      body: {
        id: row.id,
        title: newTitle,
        radius: clampedRadius
      }
    });

    if (res.overridden) {
      // 시스템 원본 행의 입력값은 원본으로 복원하고, 새로 생성된 내 커스텀 행이 트리의 대표(부모)가 되도록 새로고침
      editableCacheRows.value.set(row.id, {
        editTitle: row.title,
        radius: row.radius ?? DEFAULT_RADIUS_METERS
      });
      notifySuccess(
        '내 개인 커스텀으로 우선 저장 완료',
        res.message || `#${res.id} "${res.title}" (반경 ${res.radius}m)가 내 개인 커스텀으로 등록되었습니다.`
      );
      await refreshCacheStats();
      await refreshCacheTable();
    } else {
      row.title = res.title || newTitle;
      row.radius = res.radius ?? clampedRadius;
      row.source = res.source || 'custom';
      editableCacheRows.value.set(row.id, {
        editTitle: row.title,
        radius: row.radius
      });
      notifySuccess(
        '저장된 위치 수정 완료',
        res.message || `#${row.id} "${row.title}" (반경 ${row.radius}m) 항목이 저장되었습니다.`
      );
      await refreshCacheStats();
    }
  } catch (err) {
    notifyError('저장 실패', getErrorMessage(err));
  } finally {
    cacheSavingId.value = null;
  }
};

const deleteSelectedCacheRows = async () => {
  if (selectedCacheIds.value.length === 0) return;
  const count = selectedCacheIds.value.length;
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
      body: { ids: selectedCacheIds.value }
    });
    notifySuccess('저장된 위치 삭제 완료', res.message);
    selectedCacheIds.value = [];
    await refreshCacheStats();
    await refreshCacheTable();
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err));
  } finally {
    isDeletingSelectedCache.value = false;
  }
};

const deleteSingleCacheRow = async (row: LocationCacheItem) => {
  const title = getRowEditTitle(row.id, row.title);
  const ok = await confirmAction({
    title: '저장된 위치 삭제',
    message: `#${row.id} "${title}" 항목을 저장된 위치에서 삭제하시겠습니까?`,
    confirmLabel: '삭제',
    destructive: true
  });
  if (!ok) return;

  try {
    const res = await $fetch<{ success: boolean; deletedCount: number; message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { id: row.id }
    });
    notifySuccess('저장된 위치 삭제 완료', res.message);
    selectedCacheIds.value = selectedCacheIds.value.filter(id => id !== row.id);
    await refreshCacheStats();
    await refreshCacheTable();
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err));
  }
};

const flattenedPageRows = computed(() => {
  const list = cacheTableData.value?.list || [];
  const result: LocationCacheItem[] = [];
  for (const item of list) {
    result.push(item);
    if (item.children && item.children.length > 0) {
      result.push(...item.children);
    }
  }
  return result;
});

const isAllCacheSelected = computed(() => {
  const rows = flattenedPageRows.value;
  if (rows.length === 0) return false;
  return rows.every(item => selectedCacheIds.value.includes(item.id));
});

const toggleAllCacheSelection = () => {
  const rows = flattenedPageRows.value;
  if (isAllCacheSelected.value) {
    selectedCacheIds.value = selectedCacheIds.value.filter(
      id => !rows.some(item => item.id === id)
    );
  } else {
    const idsToAdd = rows.map(item => item.id);
    selectedCacheIds.value = Array.from(new Set([...selectedCacheIds.value, ...idsToAdd]));
  }
};

const toggleSelectCacheRow = (id: number) => {
  const idx = selectedCacheIds.value.indexOf(id);
  if (idx > -1) {
    selectedCacheIds.value.splice(idx, 1);
  } else {
    selectedCacheIds.value.push(id);
  }
};

const exportSelectedCacheToOwnTracks = () => {
  if (selectedCacheIds.value.length === 0) {
    notifyWarning('선택 항목 없음', '내보낼 장소를 1개 이상 선택해주세요.');
    return;
  }

  const selectedItems: LocationCacheItem[] = [];
  for (const id of selectedCacheIds.value) {
    const item = cachedItemMap.get(id) || cacheTableData.value?.list?.find(r => r.id === id);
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
    const title = getRowEditTitle(item.id, item.title).trim() || item.title || '지오펜스 장소';
    const rad = getRowRadius(item.id, item.radius) || DEFAULT_RADIUS_METERS;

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

<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-zinc-200 dark:border-zinc-800">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <IconText
          as="h2"
          icon="i-lucide-navigation"
          icon-class="text-gof-600 dark:text-gof-300"
          class="text-base lg:text-lg font-bold text-zinc-800 dark:text-zinc-100"
        >
          저장된 위치 & 지오펜스
        </IconText>
        <span
          v-if="isAdmin"
          class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700 shrink-0"
          title="user.admin_yn = 'Y' 관리자 계정으로 시스템 공용 위치를 관리합니다"
        >
          관리자 · 공용
        </span>
        <span
          v-else-if="isAuthenticated"
          class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800 shrink-0"
          title="시스템 공용 위치와 반경이 겹칠 때 본인의 개인 커스텀 위치가 최우선으로 적용됩니다"
        >
          개인 커스텀 우선
        </span>
      </div>
      <p class="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
        GPS 위도·경도 기준으로 저장된 위치명과 반경(지오펜스)을 관리합니다. 시스템 공용 위치와 반경이 겹치면 <strong>내 커스텀</strong> 위치가 최우선으로 적용됩니다.
      </p>
    </div>

    <div class="pb-6 border-b border-zinc-200 dark:border-zinc-800 last:border-b-0 space-y-4 text-xs">
      <!-- 로컬 DB 저장된 위치 조회 및 편집 -->
      <div class="space-y-3">
        <!-- 검색 · 필터 · 액션 바 (모바일 2줄 컴팩트 / 데스크톱 전체 노출) -->
        <div class="space-y-2 pb-3 border-b border-zinc-200 dark:border-zinc-800 text-xs">
          <!-- 1줄: 검색 입력 + 목록/지도 보기 전환 -->
          <div class="flex items-center gap-2">
            <div class="relative flex-1 min-w-0">
              <UIcon name="i-lucide-search" class="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400 text-xs pointer-events-none" />
              <input
                v-model="cacheSearchQuery"
                type="text"
                placeholder="장소명 또는 주소 검색..."
                class="w-full h-8 lg:h-7 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg pl-8 pr-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
              >
            </div>

            <!-- 테이블 / 지도 보기 전환 토글 -->
            <div class="inline-flex items-center p-0.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 border border-zinc-300/70 dark:border-zinc-700 h-8 lg:h-7 shrink-0">
              <button
                type="button"
                :class="[
                  'inline-flex items-center gap-1 px-2 h-full rounded-md text-[11px] font-semibold transition-all cursor-pointer',
                  viewMode === 'table'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                ]"
                title="목록/테이블 형태로 조회·일괄 관리"
                @click="switchToTableView()"
              >
                <UIcon name="i-lucide-table-2" class="text-xs" />
                <span class="hidden lg:inline">테이블</span>
                <span class="lg:hidden">목록</span>
              </button>
              <button
                type="button"
                :class="[
                  'inline-flex items-center gap-1 px-2 h-full rounded-md text-[11px] font-semibold transition-all cursor-pointer',
                  viewMode === 'map'
                    ? 'bg-white dark:bg-zinc-900 text-gof-700 dark:text-gof-300 shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                ]"
                title="지도 위에서 핀 드래그·반경 원 크기를 보며 직관적으로 편집"
                @click="switchToMapView()"
              >
                <UIcon name="i-lucide-map" class="text-xs" />
                <span>지도</span>
              </button>
            </div>
          </div>

          <!-- 2줄: 필터 셀렉트 + 액션 버튼 -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <!-- 필터 셀렉트 그룹 -->
            <div class="flex items-center gap-1.5 flex-1 lg:flex-initial min-w-0">
              <div v-if="isAuthenticated && !isAdmin" class="relative group/scopefilter flex-1 lg:flex-initial min-w-0">
                <select
                  v-model="cacheScopeFilter"
                  aria-label="범위 필터"
                  class="w-full lg:w-auto h-7 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-primary-500 cursor-pointer"
                  @change="cacheCurrentPage = 1"
                >
                  <option value="all">
                    전체 범위
                  </option>
                  <option value="personal">
                    내 커스텀
                  </option>
                  <option value="system">
                    시스템 공용
                  </option>
                </select>
                <div
                  role="tooltip"
                  class="hidden lg:block pointer-events-none absolute bottom-full left-0 mb-2 w-60 rounded-xl bg-zinc-900 dark:bg-zinc-800 text-white px-3 py-2 text-[11px] leading-relaxed shadow-lg border border-zinc-700/80 opacity-0 invisible group-hover/scopefilter:opacity-100 group-hover/scopefilter:visible transition-all duration-150 z-30"
                >
                  <p class="font-bold text-primary-300 mb-0.5">
                    개인 / 시스템 범위 필터
                  </p>
                  <p class="text-zinc-200">
                    나에게만 우선 적용되는 <strong>내 커스텀</strong>과 전체 공용 <strong>시스템</strong> 위치를 구분해 조회합니다.
                  </p>
                </div>
              </div>

              <div class="relative group/sourcefilter flex-1 lg:flex-initial min-w-0">
                <select
                  v-model="cacheSourceFilter"
                  aria-label="출처 필터"
                  class="w-full lg:w-auto h-7 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-primary-500 cursor-pointer"
                  @change="cacheCurrentPage = 1"
                >
                  <option v-for="src in sourceFilterOptions" :key="src.id" :value="src.id">
                    {{ src.label }}
                  </option>
                </select>
                <div
                  role="tooltip"
                  class="hidden lg:block pointer-events-none absolute bottom-full left-0 mb-2 w-56 rounded-xl bg-zinc-900 dark:bg-zinc-800 text-white px-3 py-2 text-[11px] leading-relaxed shadow-lg border border-zinc-700/80 opacity-0 invisible group-hover/sourcefilter:opacity-100 group-hover/sourcefilter:visible transition-all duration-150 z-30"
                >
                  <p class="font-bold text-gof-300 mb-0.5">
                    저장된 위치 출처 필터
                  </p>
                  <p class="text-zinc-200">
                    커스텀·네이버·카카오·구글·OSM 등 위치 출처별로 목록을 필터링합니다.
                  </p>
                </div>
              </div>

              <select
                v-model.number="cachePageLimit"
                aria-label="페이지당 표시 개수"
                class="h-7 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 text-[11px] text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-primary-500 cursor-pointer shrink-0"
              >
                <option :value="10">
                  10개
                </option>
                <option :value="25">
                  25개
                </option>
                <option :value="50">
                  50개
                </option>
                <option :value="100">
                  100개
                </option>
              </select>
            </div>

            <!-- 액션 그룹 -->
            <div class="flex items-center gap-1.5 shrink-0">
              <UButton
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-plus"
                class="h-7"
                title="세부 위도·경도·반경으로 저장된 위치를 직접 추가합니다 (ID 자동 채번)"
                @click="showManualAddForm = !showManualAddForm"
              >
                <span class="hidden lg:inline">위치 추가</span>
                <span class="lg:hidden">추가</span>
              </UButton>

              <!-- 모바일(< lg) 전용: 보조·일괄 작업 더보기 드롭다운 -->
              <UDropdownMenu :items="mobileActionMenuItems" class="lg:hidden">
                <UButton
                  size="xs"
                  :color="selectedCacheIds.length > 0 ? 'primary' : 'neutral'"
                  :variant="selectedCacheIds.length > 0 ? 'soft' : 'outline'"
                  icon="i-lucide-ellipsis-vertical"
                  class="h-7 w-7 justify-center lg:hidden"
                  square
                  :loading="isReGeocoding || isDeletingSelectedCache"
                  aria-label="일괄 작업 메뉴"
                  title="트리 펼치기 · 장소명 일괄 반영 · 선택 삭제 · 내보내기"
                />
              </UDropdownMenu>

              <!-- 데스크톱(lg 이상) 전용: 개별 액션 버튼 -->
              <div class="hidden lg:flex items-center gap-1.5">
                <UButton
                  v-if="viewMode === 'table' && hasAnyGroupedRows"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  :icon="areAllGroupsExpanded ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down'"
                  class="h-7"
                  title="반경이 겹치는 위치 트리를 모두 펼치거나 접습니다"
                  @click="toggleExpandAllGroups"
                >
                  <span>{{ areAllGroupsExpanded ? '트리 접기' : '트리 펼치기' }}</span>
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
                    class="pointer-events-none absolute bottom-full right-0 mb-2 w-72 rounded-xl bg-zinc-900 dark:bg-zinc-800 text-white px-3 py-2.5 text-[11px] leading-relaxed shadow-lg border border-zinc-700/80 opacity-0 invisible group-hover/regeocode:opacity-100 group-hover/regeocode:visible group-focus-within/regeocode:opacity-100 group-focus-within/regeocode:visible transition-all duration-150 z-30"
                  >
                    <p class="font-bold text-gof-300 mb-1">
                      기존 타임라인 장소명 일괄 반영
                    </p>
                    <p class="text-zinc-200">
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
                  title="선택한 장소들을 저장된 위치에서 삭제"
                  @click="deleteSelectedCacheRows"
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
                  title="선택한 장소들을 스마트폰 OwnTracks 지오펜스(Regions) 가져오기 파일(.otrw)로 다운로드"
                  @click="exportSelectedCacheToOwnTracks"
                >
                  <span>내보내기</span>
                </UButton>
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="reGeocodeMsg"
          class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 border border-primary-200/70 dark:border-primary-900 text-xs font-medium"
        >
          <span>{{ reGeocodeMsg }}</span>
          <button
            type="button"
            class="text-primary-500 hover:text-primary-700 dark:hover:text-primary-200 shrink-0 cursor-pointer"
            aria-label="결과 메시지 닫기"
            @click="reGeocodeMsg = ''"
          >
            <UIcon name="i-lucide-x" class="text-sm" />
          </button>
        </div>

        <!-- 저장된 위치 직접 추가 폼 (순번 ID 자동 채번) -->
        <div
          v-if="showManualAddForm"
          class="p-3.5 rounded-xl bg-gof-50/50 dark:bg-gof-900/20 border border-gof-200/80 dark:border-gof-700 space-y-2.5 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-gof-800 dark:text-gof-200 flex items-center gap-1.5">
              <UIcon name="i-lucide-map-pin-plus" class="text-sm" />
              저장된 위치 직접 추가 (커스텀)
            </span>
            <span class="text-[11px] text-gof-700/80 dark:text-gof-300/80">
              순번 ID는 자동 채번 · 같은 좌표라도 상호명이 다르면 별도 저장
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
            <input
              v-model="manualForm.title"
              type="text"
              placeholder="표시명 (예: 1층 스타벅스) *"
              class="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-gof-500"
            >
            <input
              v-model="manualForm.address"
              type="text"
              placeholder="상세 주소 (선택)"
              class="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-gof-500"
            >
            <input
              v-model="manualForm.lat"
              type="number"
              step="0.00001"
              placeholder="위도 (예: 37.56654) *"
              class="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-gof-500"
            >
            <input
              v-model="manualForm.lng"
              type="number"
              step="0.00001"
              placeholder="경도 (예: 126.97801) *"
              class="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-gof-500"
            >
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <label class="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">반경 (m):</label>
              <input
                v-model.number="manualForm.radius"
                type="number"
                min="10"
                max="1000"
                step="10"
                class="w-20 text-center bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-gof-500"
              >
              <span class="text-[11px] text-zinc-500 dark:text-zinc-400">(10~1000m, 기본 30m)</span>
            </div>

            <div class="flex items-center gap-1.5">
              <UButton
                size="xs"
                color="neutral"
                variant="ghost"
                @click="showManualAddForm = false"
              >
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
              <div class="h-[520px] bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 rounded-xl flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
                <UIcon name="i-lucide-loader" class="animate-spin text-lg mr-2" />
                <span>지도를 불러오는 중...</span>
              </div>
            </template>
          </ClientOnly>
        </div>

        <!-- 저장된 위치 목록 (모바일: 컴팩트 리스트 + 아코디언 편집 / 데스크톱: 7컬럼 테이블) -->
        <template v-else>
          <!-- 모바일(< lg) 전용: 컴팩트 읽기 전용 행 + 탭/편집 아코디언 -->
          <div class="lg:hidden border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden bg-white dark:bg-zinc-900">
            <!-- 모바일 전체 선택 헤더 -->
            <div class="px-3 py-2 bg-zinc-50 dark:bg-zinc-800/70 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
              <label class="inline-flex items-center gap-2 font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  :checked="isAllCacheSelected"
                  class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                  @change="toggleAllCacheSelection"
                >
                <span>전체 선택</span>
              </label>
              <span class="text-[11px] text-zinc-500 dark:text-zinc-400">
                행을 탭하여 이름·반경 편집
              </span>
            </div>

            <div v-if="isCacheLoading" class="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              <UIcon name="i-lucide-loader" class="animate-spin text-xl inline-block mb-1" />
              <p>저장된 위치 목록을 불러오는 중...</p>
            </div>

            <div v-else-if="!cacheTableData?.list || cacheTableData.list.length === 0" class="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              <UIcon name="i-lucide-map-pin-off" class="text-2xl inline-block mb-1 text-zinc-300 dark:text-zinc-600" />
              <p>검색 조건에 일치하는 저장된 위치가 없습니다.</p>
            </div>

            <div v-else class="divide-y divide-zinc-200 dark:divide-zinc-800">
              <template v-for="row in cacheTableData.list" :key="`mobile-${row.id}`">
                <!-- 대표(부모) 위치 요약 + 아코디언 편집 -->
                <div
                  :class="[
                    'transition-colors',
                    selectedCacheIds.includes(row.id) ? 'bg-gof-50/40 dark:bg-gof-900/20' : ''
                  ]"
                >
                  <div
                    class="px-3 py-2.5 flex items-start gap-2.5 cursor-pointer"
                    @click="toggleMobileEdit(row.id)"
                  >
                    <input
                      type="checkbox"
                      :checked="selectedCacheIds.includes(row.id)"
                      class="mt-0.5 w-4 h-4 rounded text-primary-600 focus:ring-primary-500 shrink-0 cursor-pointer"
                      @click.stop
                      @change="toggleSelectCacheRow(row.id)"
                    >

                    <div class="flex-1 min-w-0 space-y-1">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="font-bold text-xs text-zinc-900 dark:text-zinc-50 truncate">
                          {{ getRowEditTitle(row.id, row.title) || '이름 없음' }}
                        </span>
                        <span class="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                          {{ getRowRadius(row.id, row.radius) }}m
                        </span>
                        <span
                          :class="['text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0', getSourceBadgeInfo(row).class]"
                        >
                          {{ getSourceBadgeInfo(row).label }}
                        </span>
                        <button
                          v-if="row.children && row.children.length > 0"
                          type="button"
                          class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-gof-50 dark:bg-gof-900/70 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700 shrink-0 cursor-pointer"
                          @click.stop="toggleGroupExpand(row.id)"
                        >
                          +{{ row.children.length }}
                        </button>
                      </div>

                      <p class="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {{ row.address || '주소 정보 없음' }}
                      </p>
                    </div>

                    <button
                      type="button"
                      class="p-1 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 shrink-0 cursor-pointer"
                      :aria-label="mobileEditingId === row.id ? '편집 닫기' : '위치 편집'"
                      @click.stop="toggleMobileEdit(row.id)"
                    >
                      <UIcon
                        :name="mobileEditingId === row.id ? 'i-lucide-chevron-up' : 'i-lucide-pencil'"
                        class="size-3.5"
                      />
                    </button>
                  </div>

                  <!-- 펼쳐진 인라인 편집 영역 -->
                  <div
                    v-if="mobileEditingId === row.id"
                    class="px-3 pb-3 pt-2 bg-zinc-50/90 dark:bg-zinc-800/60 border-t border-zinc-200/80 dark:border-zinc-700/80 space-y-2.5 text-xs"
                  >
                    <div class="space-y-1">
                      <label class="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                        표시명 (#{{ row.id }})
                      </label>
                      <input
                        type="text"
                        :value="getRowEditTitle(row.id, row.title)"
                        placeholder="지오펜스 표시명 입력..."
                        class="w-full h-8 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary-500"
                        @input="setRowEditTitle(row.id, ($event.target as HTMLInputElement).value)"
                      >
                    </div>

                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-1.5">
                        <label class="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 shrink-0">반경(m)</label>
                        <input
                          type="number"
                          min="10"
                          max="1000"
                          step="10"
                          :value="getRowRadius(row.id, row.radius)"
                          class="w-20 h-8 text-center bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                          @input="setRowRadius(row.id, parseInt(($event.target as HTMLInputElement).value, 10) || DEFAULT_RADIUS_METERS)"
                        >
                      </div>

                      <button
                        type="button"
                        class="inline-flex items-center gap-1 font-mono text-[11px] text-gof-600 dark:text-gof-300 hover:underline cursor-pointer truncate"
                        @click="openLocationOnMap(row.id)"
                      >
                        <UIcon name="i-lucide-map-pin" class="size-3 shrink-0" />
                        <span>{{ row.lat.toFixed(5) }}, {{ row.lng.toFixed(5) }}</span>
                      </button>
                    </div>

                    <div class="flex items-center justify-between gap-2 pt-1">
                      <UButton
                        size="xs"
                        color="error"
                        variant="ghost"
                        icon="i-lucide-trash"
                        :disabled="!canDeleteRow(row)"
                        @click="deleteSingleCacheRow(row)"
                      >
                        삭제
                      </UButton>

                      <div class="flex items-center gap-1.5">
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="outline"
                          icon="i-lucide-copy-plus"
                          @click="prefillManualFromRow(row)"
                        >
                          복사 추가
                        </UButton>
                        <UButton
                          size="xs"
                          color="primary"
                          variant="solid"
                          icon="i-lucide-save"
                          :loading="cacheSavingId === row.id"
                          @click="saveCacheTitle(row)"
                        >
                          저장
                        </UButton>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- 모바일 인접(자식) 위치 행 -->
                <div
                  v-for="child in (row.children && isGroupExpanded(row.id) ? row.children : [])"
                  :key="`mobile-child-${child.id}`"
                  :class="[
                    'pl-6 bg-zinc-50/60 dark:bg-zinc-800/30 border-l-2 border-gof-300 dark:border-gof-700',
                    selectedCacheIds.includes(child.id) ? 'bg-gof-50/50 dark:bg-gof-900/30' : ''
                  ]"
                >
                  <div
                    class="px-3 py-2 flex items-start gap-2 cursor-pointer"
                    @click="toggleMobileEdit(child.id)"
                  >
                    <input
                      type="checkbox"
                      :checked="selectedCacheIds.includes(child.id)"
                      class="mt-0.5 w-4 h-4 rounded text-primary-600 focus:ring-primary-500 shrink-0 cursor-pointer"
                      @click.stop
                      @change="toggleSelectCacheRow(child.id)"
                    >

                    <div class="flex-1 min-w-0 space-y-0.5">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="text-[10px] font-mono px-1 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 shrink-0">
                          {{ child.distance_from_parent ?? 0 }}m
                        </span>
                        <span class="font-semibold text-xs text-zinc-800 dark:text-zinc-100 truncate">
                          {{ getRowEditTitle(child.id, child.title) || '이름 없음' }}
                        </span>
                        <span
                          :class="['text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0', getSourceBadgeInfo(child).class]"
                        >
                          {{ getSourceBadgeInfo(child).label }}
                        </span>
                      </div>
                      <p class="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {{ child.address || '주소 정보 없음' }}
                      </p>
                    </div>

                    <button
                      type="button"
                      class="p-1 rounded-md text-zinc-500 dark:text-zinc-400 shrink-0 cursor-pointer"
                      @click.stop="toggleMobileEdit(child.id)"
                    >
                      <UIcon
                        :name="mobileEditingId === child.id ? 'i-lucide-chevron-up' : 'i-lucide-pencil'"
                        class="size-3.5"
                      />
                    </button>
                  </div>

                  <div
                    v-if="mobileEditingId === child.id"
                    class="px-3 pb-3 pt-2 bg-zinc-100/70 dark:bg-zinc-800/70 border-t border-zinc-200/80 dark:border-zinc-700/80 space-y-2.5 text-xs"
                  >
                    <input
                      type="text"
                      :value="getRowEditTitle(child.id, child.title)"
                      placeholder="지오펜스 표시명 입력..."
                      class="w-full h-8 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 text-xs font-medium text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      @input="setRowEditTitle(child.id, ($event.target as HTMLInputElement).value)"
                    >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-1.5">
                        <label class="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 shrink-0">반경(m)</label>
                        <input
                          type="number"
                          min="10"
                          max="1000"
                          step="10"
                          :value="getRowRadius(child.id, child.radius)"
                          class="w-20 h-8 text-center bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                          @input="setRowRadius(child.id, parseInt(($event.target as HTMLInputElement).value, 10) || DEFAULT_RADIUS_METERS)"
                        >
                      </div>
                      <button
                        type="button"
                        class="inline-flex items-center gap-1 font-mono text-[11px] text-gof-600 dark:text-gof-300 hover:underline cursor-pointer"
                        @click="openLocationOnMap(child.id)"
                      >
                        <UIcon name="i-lucide-map-pin" class="size-3 shrink-0" />
                        <span>{{ child.lat.toFixed(5) }}, {{ child.lng.toFixed(5) }}</span>
                      </button>
                    </div>
                    <div class="flex items-center justify-between gap-2 pt-1">
                      <UButton
                        size="xs"
                        color="error"
                        variant="ghost"
                        icon="i-lucide-trash"
                        :disabled="!canDeleteRow(child)"
                        @click="deleteSingleCacheRow(child)"
                      >
                        삭제
                      </UButton>
                      <div class="flex items-center gap-1.5">
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="outline"
                          icon="i-lucide-copy-plus"
                          @click="prefillManualFromRow(child)"
                        >
                          복사 추가
                        </UButton>
                        <UButton
                          size="xs"
                          color="primary"
                          variant="solid"
                          icon="i-lucide-save"
                          :loading="cacheSavingId === child.id"
                          @click="saveCacheTitle(child)"
                        >
                          저장
                        </UButton>
                      </div>
                    </div>
                  </div>
                </div>
              </template>
            </div>
          </div>

          <!-- 데스크톱(lg 이상) 전용: 7컬럼 테이블 -->
          <div class="hidden lg:block overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-xl">
            <table class="w-full text-left text-xs divide-y divide-zinc-200 dark:divide-zinc-800">
              <thead class="bg-zinc-50 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300 font-semibold">
                <tr>
                  <th class="px-2 py-2.5 w-9 text-center">
                    <input
                      type="checkbox"
                      :checked="isAllCacheSelected"
                      class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                      @change="toggleAllCacheSelection"
                    >
                  </th>
                  <th class="px-2 py-2.5 w-12 text-center">
                    ID
                  </th>
                  <th class="px-2.5 py-2.5 min-w-[180px]">
                    표시명 (수정 가능)
                  </th>
                  <th class="px-2.5 py-2.5 min-w-[200px]">
                    주소 / 좌표
                  </th>
                  <th class="px-2 py-2.5 w-20 text-center whitespace-nowrap">
                    반경 (m)
                  </th>
                  <th class="px-2 py-2.5 w-20 text-center whitespace-nowrap">
                    구분
                  </th>
                  <th class="px-2 py-2.5 w-24 text-center whitespace-nowrap">
                    관리
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-zinc-100 dark:divide-zinc-800/60 bg-white dark:bg-zinc-900">
                <tr v-if="isCacheLoading">
                  <td colspan="7" class="p-8 text-center text-zinc-500 dark:text-zinc-400">
                    <UIcon name="i-lucide-loader" class="animate-spin text-xl inline-block mb-1" />
                    <p>저장된 위치 목록을 불러오는 중...</p>
                  </td>
                </tr>
                <tr v-else-if="!cacheTableData?.list || cacheTableData.list.length === 0">
                  <td colspan="7" class="p-8 text-center text-zinc-500 dark:text-zinc-400">
                    <UIcon name="i-lucide-map-pin-off" class="text-2xl inline-block mb-1 text-zinc-300 dark:text-zinc-600" />
                    <p>검색 조건에 일치하는 저장된 위치가 없습니다.</p>
                  </td>
                </tr>
                <template
                  v-for="row in cacheTableData.list"
                  v-else
                  :key="row.id"
                >
                  <!-- 대표(부모) 위치 행 -->
                  <tr
                    :class="[
                      'hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors',
                      selectedCacheIds.includes(row.id) ? 'bg-gof-50/40 dark:bg-gof-900/20' : ''
                    ]"
                  >
                    <td class="px-2 py-2.5 text-center">
                      <input
                        type="checkbox"
                        :checked="selectedCacheIds.includes(row.id)"
                        class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                        @change="toggleSelectCacheRow(row.id)"
                      >
                    </td>

                    <td class="px-2 py-2.5 text-center font-mono text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      #{{ row.id }}
                    </td>

                    <td class="px-2.5 py-2.5">
                      <div class="flex items-center gap-1.5">
                        <button
                          v-if="row.children && row.children.length > 0"
                          type="button"
                          class="w-6 h-6 rounded-md flex items-center justify-center bg-gof-50 dark:bg-gof-900/60 text-gof-600 dark:text-gof-300 border border-gof-200/80 dark:border-gof-700 hover:bg-gof-100 dark:hover:bg-gof-900/60 shrink-0 cursor-pointer transition-colors"
                          :title="isGroupExpanded(row.id) ? '반경 내 인접 위치 접기' : `같은 반경 내 인접 위치 ${row.children.length}개 펼치기`"
                          @click="toggleGroupExpand(row.id)"
                        >
                          <UIcon
                            :name="isGroupExpanded(row.id) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                            class="text-xs"
                          />
                        </button>

                        <input
                          type="text"
                          :value="getRowEditTitle(row.id, row.title)"
                          placeholder="지오펜스 표시명 입력..."
                          class="w-full min-w-0 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-gof-500 focus:bg-white dark:focus:bg-zinc-900 transition-all"
                          @input="setRowEditTitle(row.id, ($event.target as HTMLInputElement).value)"
                        >

                        <button
                          v-if="row.children && row.children.length > 0"
                          type="button"
                          class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-gof-50 dark:bg-gof-900/70 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700 whitespace-nowrap shrink-0 cursor-pointer hover:bg-gof-100 dark:hover:bg-gof-900/60"
                          :title="`반경 내 인접 위치 ${row.children.length}개 (클릭하여 펼치기/접기)`"
                          @click="toggleGroupExpand(row.id)"
                        >
                          +{{ row.children.length }}
                        </button>
                      </div>
                    </td>

                    <td class="px-2.5 py-2.5 max-w-[260px]">
                      <p class="text-xs text-zinc-700 dark:text-zinc-200 truncate" :title="row.address">
                        {{ row.address || '주소 정보 없음' }}
                      </p>
                      <button
                        type="button"
                        class="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-gof-600 dark:hover:text-gof-300 transition-colors cursor-pointer whitespace-nowrap"
                        :title="`지도에서 위치·반경 보기 및 편집 (위도: ${row.lat}, 경도: ${row.lng})`"
                        @click="openLocationOnMap(row.id)"
                      >
                        <UIcon name="i-lucide-map-pin" class="text-[11px] text-gof-600 dark:text-gof-300 shrink-0" />
                        <span class="underline decoration-dotted underline-offset-2">{{ row.lat.toFixed(5) }}, {{ row.lng.toFixed(5) }}</span>
                      </button>
                    </td>

                    <td class="px-2 py-2.5 text-center">
                      <input
                        type="number"
                        min="10"
                        max="1000"
                        step="10"
                        :value="getRowRadius(row.id, row.radius)"
                        class="w-16 text-center bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-1.5 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                        title="지오펜스 매칭 및 OwnTracks 내보내기 반경 (10~1000m, 기본 30m)"
                        @input="setRowRadius(row.id, parseInt(($event.target as HTMLInputElement).value, 10) || DEFAULT_RADIUS_METERS)"
                      >
                    </td>

                    <td class="px-2 py-2.5 text-center whitespace-nowrap">
                      <span
                        v-if="isPersonalRow(row)"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800"
                        title="내 계정에만 최우선으로 적용되는 개인 커스텀 위치"
                      >
                        {{ getPersonalBadgeLabel(row) }}
                      </span>
                      <span
                        v-else-if="row.source === 'custom'"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700"
                        title="관리자가 수정·등록한 시스템 공용 커스텀 위치"
                      >
                        커스텀
                      </span>
                      <span
                        v-else-if="row.source === 'naver'"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800"
                        title="시스템 공용 위치 (네이버 지도)"
                      >
                        네이버
                      </span>
                      <span
                        v-else-if="row.source === 'google'"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700"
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
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                        title="시스템 공용 위치"
                      >
                        {{ row.source ? row.source.toUpperCase() : '기타' }}
                      </span>
                    </td>

                    <td class="px-2 py-2.5 text-center whitespace-nowrap">
                      <div class="flex items-center justify-center gap-0.5">
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="ghost"
                          icon="i-lucide-save"
                          :loading="cacheSavingId === row.id"
                          :title="getSaveButtonTooltip(row)"
                          @click="saveCacheTitle(row)"
                        />
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="ghost"
                          icon="i-lucide-copy-plus"
                          title="이 좌표를 복사해 같은 위치/인접 장소 신규 추가"
                          @click="prefillManualFromRow(row)"
                        />
                        <UButton
                          size="xs"
                          color="error"
                          variant="ghost"
                          icon="i-lucide-trash"
                          :disabled="!canDeleteRow(row)"
                          :title="canDeleteRow(row) ? '이 항목을 저장된 위치에서 삭제' : '시스템 공용 위치는 관리자만 삭제할 수 있습니다'"
                          @click="deleteSingleCacheRow(row)"
                        />
                      </div>
                    </td>
                  </tr>

                  <!-- 반경 내 인접(자식) 위치 트리 행 -->
                  <tr
                    v-for="child in (row.children && isGroupExpanded(row.id) ? row.children : [])"
                    :key="child.id"
                    :class="[
                      'bg-zinc-50/70 dark:bg-zinc-800/35 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/60 transition-colors',
                      selectedCacheIds.includes(child.id) ? 'bg-gof-50/50 dark:bg-gof-900/30' : ''
                    ]"
                  >
                    <td class="px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        :checked="selectedCacheIds.includes(child.id)"
                        class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                        @change="toggleSelectCacheRow(child.id)"
                      >
                    </td>

                    <td class="px-2 py-2 text-center font-mono text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      #{{ child.id }}
                    </td>

                    <td class="px-2.5 py-2 pl-5">
                      <div class="flex items-center gap-1.5">
                        <span class="text-zinc-300 dark:text-zinc-600 font-mono select-none shrink-0">└</span>
                        <span
                          class="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 shrink-0"
                          :title="`대표 위치(#${row.id})로부터 약 ${child.distance_from_parent ?? 0}m 거리`"
                        >
                          {{ child.distance_from_parent ?? 0 }}m
                        </span>
                        <input
                          type="text"
                          :value="getRowEditTitle(child.id, child.title)"
                          placeholder="지오펜스 표시명 입력..."
                          class="w-full min-w-0 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-gof-500 transition-all"
                          @input="setRowEditTitle(child.id, ($event.target as HTMLInputElement).value)"
                        >
                      </div>
                    </td>

                    <td class="px-2.5 py-2 max-w-[260px]">
                      <p class="text-xs text-zinc-600 dark:text-zinc-300 truncate" :title="child.address">
                        {{ child.address || '주소 정보 없음' }}
                      </p>
                      <button
                        type="button"
                        class="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-gof-600 dark:hover:text-gof-300 transition-colors cursor-pointer whitespace-nowrap"
                        :title="`지도에서 위치·반경 보기 및 편집 (위도: ${child.lat}, 경도: ${child.lng})`"
                        @click="openLocationOnMap(child.id)"
                      >
                        <UIcon name="i-lucide-map-pin" class="text-[10px] text-gof-600 dark:text-gof-300 shrink-0" />
                        <span class="underline decoration-dotted underline-offset-2">{{ child.lat.toFixed(5) }}, {{ child.lng.toFixed(5) }}</span>
                      </button>
                    </td>

                    <td class="px-2 py-2 text-center">
                      <input
                        type="number"
                        min="10"
                        max="1000"
                        step="10"
                        :value="getRowRadius(child.id, child.radius)"
                        class="w-16 text-center bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-1.5 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                        @input="setRowRadius(child.id, parseInt(($event.target as HTMLInputElement).value, 10) || DEFAULT_RADIUS_METERS)"
                      >
                    </td>

                    <td class="px-2 py-2 text-center whitespace-nowrap">
                      <span
                        v-if="isPersonalRow(child)"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800"
                        title="내 계정에만 최우선으로 적용되는 개인 커스텀 위치"
                      >
                        {{ getPersonalBadgeLabel(child) }}
                      </span>
                      <span
                        v-else-if="child.source === 'custom'"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700"
                        title="관리자가 수정·등록한 시스템 공용 커스텀 위치"
                      >
                        커스텀
                      </span>
                      <span
                        v-else-if="child.source === 'naver'"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800"
                        title="시스템 공용 위치 (네이버 지도)"
                      >
                        네이버
                      </span>
                      <span
                        v-else-if="child.source === 'google'"
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700"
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
                        class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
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
                          :title="getSaveButtonTooltip(child)"
                          @click="saveCacheTitle(child)"
                        />
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="ghost"
                          icon="i-lucide-copy-plus"
                          title="이 좌표를 복사해 같은 위치/인접 장소 신규 추가"
                          @click="prefillManualFromRow(child)"
                        />
                        <UButton
                          size="xs"
                          color="error"
                          variant="ghost"
                          icon="i-lucide-trash"
                          :disabled="!canDeleteRow(child)"
                          :title="canDeleteRow(child) ? '이 항목을 저장된 위치에서 삭제' : '시스템 공용 위치는 관리자만 삭제할 수 있습니다'"
                          @click="deleteSingleCacheRow(child)"
                        />
                      </div>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 하단 페이지네이션 컨트롤 -->
        <div v-if="viewMode === 'table' && cacheTableData && cacheTableData.totalPages > 1" class="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
          <span class="text-zinc-500 dark:text-zinc-400 text-[11px]">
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
            <span class="px-2 font-mono font-semibold text-zinc-700 dark:text-zinc-200">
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
import type { DropdownMenuItem } from '@nuxt/ui'
import type { LocationCacheItem, LocationCachePageResponse, LocationCacheStats } from '#shared/types/domain'
import { getTodayKst } from '#shared/utils/date'

const { notifySuccess, notifyError, notifyWarning, confirmAction } = useAppFeedback()

const DEFAULT_RADIUS_METERS = 30

const sourceFilterOptions = [
  { id: 'all', label: '전체' },
  { id: 'custom', label: '커스텀' },
  { id: 'naver', label: '네이버' },
  { id: 'kakao', label: '카카오' },
  { id: 'google', label: '구글' },
  { id: 'osm', label: 'OSM' }
]

const isReGeocoding = ref(false)
const reGeocodeMsg = ref('')

const { refresh: refreshCacheStats } = useLazyFetch<LocationCacheStats>('/api/settings/cache-stats', {
  immediate: false
})

const cacheSearchQuery = ref('')
const cacheSourceFilter = ref('all')
const cacheScopeFilter = ref<'all' | 'personal' | 'system'>('all')
const viewMode = ref<'table' | 'map'>('table')
const mapFocusId = ref<number | null>(null)
const cacheCurrentPage = ref(1)
const cachePageLimit = ref(25)
const selectedCacheIds = ref<number[]>([])
const cacheSavingId = ref<number | null>(null)

const showManualAddForm = ref(false)
const isAddingManualLocation = ref(false)
const manualForm = reactive({
  title: '',
  address: '',
  lat: '' as string | number,
  lng: '' as string | number,
  radius: DEFAULT_RADIUS_METERS
})

const isDeletingSelectedCache = ref(false)

const { data: cacheTableData, pending: isCacheLoading, refresh: refreshCacheTable } = useLazyFetch<LocationCachePageResponse>(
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
)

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
})

const switchToTableView = async () => {
  viewMode.value = 'table'
  editableCacheRows.value.clear()
  await refreshCacheTable()
  syncEditableFromList(cacheTableData.value?.list, true)
}

const switchToMapView = async (focusId?: number) => {
  if (focusId) mapFocusId.value = focusId
  viewMode.value = 'map'
  await fetchMapLocations()
}

const openLocationOnMap = async (id: number) => {
  await switchToMapView(id)
}

const handleMapDataRefresh = async () => {
  editableCacheRows.value.clear()
  await Promise.all([
    fetchMapLocations(),
    refreshCacheStats(),
    refreshCacheTable()
  ])
  syncEditableFromList(cacheTableData.value?.list, true)
}

watch([cacheSearchQuery, cacheSourceFilter, cacheScopeFilter], () => {
  if (viewMode.value === 'map') {
    fetchMapLocations()
  }
})

const isAdmin = computed(() => Boolean(cacheTableData.value?.isAdmin))
const isAuthenticated = computed(() => Boolean(cacheTableData.value?.isAuthenticated))

const isPersonalRow = (row: LocationCacheItem) => {
  if (row.scope === 'personal') return true
  if (row.scope === 'system') return false
  return row.owner_admin_yn === 'N'
}

const getPersonalBadgeLabel = (row: LocationCacheItem) => {
  if (!row.source || row.source === 'custom') return '내 커스텀'
  const sourceLabels: Record<string, string> = {
    naver: '내·네이버',
    google: '내·구글',
    kakao: '내·카카오',
    osm: '내·OSM',
    csv: '내·CSV',
    import: '내·가져오기'
  }
  return sourceLabels[row.source] || `내·${row.source.toUpperCase()}`
}

const canDeleteRow = (row: LocationCacheItem) => {
  return isPersonalRow(row) || isAdmin.value
}

const getSaveButtonTooltip = (row: LocationCacheItem) => {
  if (isPersonalRow(row)) return '내 개인 커스텀 위치 변경사항 저장'
  if (isAdmin.value) {
    return '관리자 권한으로 시스템 공용 원본을 직접 수정'
  }
  return '시스템 원본은 유지하고 내 개인 커스텀으로 최우선 저장'
}

const cachedItemMap = new Map<number, LocationCacheItem>()
const editableCacheRows = ref<Map<number, { editTitle: string, radius: number }>>(new Map())
const expandedGroupIds = ref<number[]>([])
const mobileEditingId = ref<number | null>(null)

const toggleMobileEdit = (id: number) => {
  mobileEditingId.value = mobileEditingId.value === id ? null : id
}

const mobileActionMenuItems = computed<DropdownMenuItem[][]>(() => {
  const firstGroup: DropdownMenuItem[] = [
    {
      label: '장소명 일괄 반영',
      icon: 'i-lucide-map-pinned',
      disabled: isReGeocoding.value,
      onSelect: () => runReGeocode()
    }
  ]
  if (viewMode.value === 'table' && hasAnyGroupedRows.value) {
    firstGroup.unshift({
      label: areAllGroupsExpanded.value ? '인접 위치 트리 접기' : '인접 위치 트리 펼치기',
      icon: areAllGroupsExpanded.value ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down',
      onSelect: () => toggleExpandAllGroups()
    })
  }
  return [
    firstGroup,
    [
      {
        label: `OwnTracks 내보내기 (${selectedCacheIds.value.length}개)`,
        icon: 'i-lucide-download',
        disabled: selectedCacheIds.value.length === 0,
        onSelect: () => exportSelectedCacheToOwnTracks()
      },
      {
        label: `선택 삭제 (${selectedCacheIds.value.length}개)`,
        icon: 'i-lucide-trash-2',
        color: 'error',
        disabled: selectedCacheIds.value.length === 0 || isDeletingSelectedCache.value,
        onSelect: () => deleteSelectedCacheRows()
      }
    ]
  ]
})

const getSourceBadgeInfo = (row: LocationCacheItem): { label: string, class: string } => {
  if (isPersonalRow(row)) {
    return {
      label: getPersonalBadgeLabel(row),
      class: 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border-primary-200 dark:border-primary-800'
    }
  }
  if (row.source === 'custom') {
    return {
      label: '커스텀',
      class: 'bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border-gof-200 dark:border-gof-700'
    }
  }
  if (row.source === 'naver') {
    return {
      label: '네이버',
      class: 'bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-300 border-primary-200 dark:border-primary-800'
    }
  }
  if (row.source === 'google') {
    return {
      label: '구글',
      class: 'bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border-gof-200 dark:border-gof-700'
    }
  }
  if (row.source === 'kakao') {
    return {
      label: '카카오',
      class: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
    }
  }
  return {
    label: row.source ? row.source.toUpperCase() : '기타',
    class: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
  }
}

const registerEditableItem = (item: LocationCacheItem, force = false) => {
  cachedItemMap.set(item.id, item)
  if (force || !editableCacheRows.value.has(item.id)) {
    editableCacheRows.value.set(item.id, {
      editTitle: item.title || '',
      radius: item.radius ?? DEFAULT_RADIUS_METERS
    })
  }
}

const syncEditableFromList = (list?: LocationCacheItem[], force = false) => {
  if (!list) return
  for (const item of list) {
    registerEditableItem(item, force)
    if (item.children && item.children.length > 0) {
      for (const child of item.children) {
        registerEditableItem(child, force)
      }
    }
  }
}

watch(() => cacheTableData.value?.list, (newList) => {
  syncEditableFromList(newList, false)
}, { immediate: true })

const isGroupExpanded = (id: number) => expandedGroupIds.value.includes(id)

const toggleGroupExpand = (id: number) => {
  const idx = expandedGroupIds.value.indexOf(id)
  if (idx > -1) {
    expandedGroupIds.value.splice(idx, 1)
  } else {
    expandedGroupIds.value.push(id)
  }
}

const groupedRowIdsOnPage = computed(() => {
  const list = cacheTableData.value?.list || []
  return list.filter(item => item.children && item.children.length > 0).map(item => item.id)
})

const hasAnyGroupedRows = computed(() => groupedRowIdsOnPage.value.length > 0)

const areAllGroupsExpanded = computed(() => {
  if (groupedRowIdsOnPage.value.length === 0) return false
  return groupedRowIdsOnPage.value.every(id => expandedGroupIds.value.includes(id))
})

const toggleExpandAllGroups = () => {
  if (areAllGroupsExpanded.value) {
    expandedGroupIds.value = expandedGroupIds.value.filter(id => !groupedRowIdsOnPage.value.includes(id))
  } else {
    expandedGroupIds.value = Array.from(new Set([...expandedGroupIds.value, ...groupedRowIdsOnPage.value]))
  }
}

const getErrorMessage = (err: unknown): string => {
  const e = err as { data?: { statusMessage?: string, message?: string }, message?: string }
  return e?.data?.statusMessage || e?.data?.message || e?.message || '알 수 없는 오류'
}

const getRowEditTitle = (id: number, fallback: string) => {
  return editableCacheRows.value.get(id)?.editTitle ?? fallback
}

const setRowEditTitle = (id: number, val: string) => {
  const current = editableCacheRows.value.get(id) || { editTitle: '', radius: DEFAULT_RADIUS_METERS }
  current.editTitle = val
  editableCacheRows.value.set(id, current)
}

const getRowRadius = (id: number, fallback?: number) => {
  return editableCacheRows.value.get(id)?.radius ?? fallback ?? DEFAULT_RADIUS_METERS
}

const setRowRadius = (id: number, val: number) => {
  const current = editableCacheRows.value.get(id) || { editTitle: '', radius: DEFAULT_RADIUS_METERS }
  current.radius = val
  editableCacheRows.value.set(id, current)
}

const prefillManualFromRow = (row: LocationCacheItem) => {
  manualForm.title = ''
  manualForm.address = row.address || ''
  manualForm.lat = Number(row.lat.toFixed(6))
  manualForm.lng = Number(row.lng.toFixed(6))
  manualForm.radius = row.radius ?? DEFAULT_RADIUS_METERS
  showManualAddForm.value = true
}

const createManualLocation = async () => {
  const title = manualForm.title.trim()
  const lat = Number(manualForm.lat)
  const lng = Number(manualForm.lng)
  if (!title) {
    notifyWarning('표시명 입력 필요', '장소 표시명을 입력해주세요.')
    return
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    notifyWarning('좌표 확인 필요', '유효한 위도와 경도 숫자를 입력해주세요.')
    return
  }

  isAddingManualLocation.value = true
  try {
    const res = await $fetch<{ success: boolean, message: string, item?: LocationCacheItem }>('/api/settings/location-cache', {
      method: 'POST',
      body: {
        title,
        address: manualForm.address.trim(),
        lat,
        lng,
        radius: manualForm.radius
      }
    })
    notifySuccess('저장된 위치 등록 완료', res.message)
    manualForm.title = ''
    manualForm.address = ''
    manualForm.lat = ''
    manualForm.lng = ''
    manualForm.radius = DEFAULT_RADIUS_METERS
    showManualAddForm.value = false
    cacheCurrentPage.value = 1
    await refreshCacheStats()
    await refreshCacheTable()
  } catch (err) {
    notifyError('위치 등록 실패', getErrorMessage(err))
  } finally {
    isAddingManualLocation.value = false
  }
}

const saveCacheTitle = async (row: LocationCacheItem) => {
  const newTitle = getRowEditTitle(row.id, row.title).trim()
  if (!newTitle) {
    notifyWarning('표시명 입력 필요', '표시명을 입력해주세요.')
    return
  }
  const rawRadius = getRowRadius(row.id, row.radius)
  const clampedRadius = Math.max(10, Math.min(1000, Math.round(Number(rawRadius) || DEFAULT_RADIUS_METERS)))

  cacheSavingId.value = row.id
  try {
    const res = await $fetch<{
      success: boolean
      overridden?: boolean
      id: number
      title: string
      radius: number
      source: string
      scope?: 'personal' | 'system'
      message?: string
    }>('/api/settings/location-cache', {
      method: 'PUT',
      body: {
        id: row.id,
        title: newTitle,
        radius: clampedRadius
      }
    })

    if (res.overridden) {
      // 시스템 원본 행의 입력값은 원본으로 복원하고, 새로 생성된 내 커스텀 행이 트리의 대표(부모)가 되도록 새로고침
      editableCacheRows.value.set(row.id, {
        editTitle: row.title,
        radius: row.radius ?? DEFAULT_RADIUS_METERS
      })
      notifySuccess(
        '내 개인 커스텀으로 우선 저장 완료',
        res.message || `#${res.id} "${res.title}" (반경 ${res.radius}m)가 내 개인 커스텀으로 등록되었습니다.`
      )
      await refreshCacheStats()
      await refreshCacheTable()
    } else {
      row.title = res.title || newTitle
      row.radius = res.radius ?? clampedRadius
      row.source = res.source || 'custom'
      editableCacheRows.value.set(row.id, {
        editTitle: row.title,
        radius: row.radius
      })
      notifySuccess(
        '저장된 위치 수정 완료',
        res.message || `#${row.id} "${row.title}" (반경 ${row.radius}m) 항목이 저장되었습니다.`
      )
      await refreshCacheStats()
    }
  } catch (err) {
    notifyError('저장 실패', getErrorMessage(err))
  } finally {
    cacheSavingId.value = null
  }
}

const deleteSelectedCacheRows = async () => {
  if (selectedCacheIds.value.length === 0) return
  const count = selectedCacheIds.value.length
  const ok = await confirmAction({
    title: '저장된 위치 일괄 삭제',
    message: `선택하신 ${count}개의 저장된 위치 항목을 정말 삭제하시겠습니까?`,
    confirmLabel: '삭제',
    destructive: true
  })
  if (!ok) return

  isDeletingSelectedCache.value = true
  try {
    const res = await $fetch<{ success: boolean, deletedCount: number, message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { ids: selectedCacheIds.value }
    })
    notifySuccess('저장된 위치 삭제 완료', res.message)
    selectedCacheIds.value = []
    await refreshCacheStats()
    await refreshCacheTable()
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err))
  } finally {
    isDeletingSelectedCache.value = false
  }
}

const deleteSingleCacheRow = async (row: LocationCacheItem) => {
  const title = getRowEditTitle(row.id, row.title)
  const ok = await confirmAction({
    title: '저장된 위치 삭제',
    message: `#${row.id} "${title}" 항목을 저장된 위치에서 삭제하시겠습니까?`,
    confirmLabel: '삭제',
    destructive: true
  })
  if (!ok) return

  try {
    const res = await $fetch<{ success: boolean, deletedCount: number, message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { id: row.id }
    })
    notifySuccess('저장된 위치 삭제 완료', res.message)
    selectedCacheIds.value = selectedCacheIds.value.filter(id => id !== row.id)
    await refreshCacheStats()
    await refreshCacheTable()
  } catch (err) {
    notifyError('삭제 실패', getErrorMessage(err))
  }
}

const flattenedPageRows = computed(() => {
  const list = cacheTableData.value?.list || []
  const result: LocationCacheItem[] = []
  for (const item of list) {
    result.push(item)
    if (item.children && item.children.length > 0) {
      result.push(...item.children)
    }
  }
  return result
})

const isAllCacheSelected = computed(() => {
  const rows = flattenedPageRows.value
  if (rows.length === 0) return false
  return rows.every(item => selectedCacheIds.value.includes(item.id))
})

const toggleAllCacheSelection = () => {
  const rows = flattenedPageRows.value
  if (isAllCacheSelected.value) {
    selectedCacheIds.value = selectedCacheIds.value.filter(
      id => !rows.some(item => item.id === id)
    )
  } else {
    const idsToAdd = rows.map(item => item.id)
    selectedCacheIds.value = Array.from(new Set([...selectedCacheIds.value, ...idsToAdd]))
  }
}

const toggleSelectCacheRow = (id: number) => {
  const idx = selectedCacheIds.value.indexOf(id)
  if (idx > -1) {
    selectedCacheIds.value.splice(idx, 1)
  } else {
    selectedCacheIds.value.push(id)
  }
}

const exportSelectedCacheToOwnTracks = () => {
  if (selectedCacheIds.value.length === 0) {
    notifyWarning('선택 항목 없음', '내보낼 장소를 1개 이상 선택해주세요.')
    return
  }

  const selectedItems: LocationCacheItem[] = []
  for (const id of selectedCacheIds.value) {
    const item = cachedItemMap.get(id) || cacheTableData.value?.list?.find(r => r.id === id)
    if (item && item.lat && item.lng) {
      selectedItems.push(item)
    }
  }

  if (selectedItems.length === 0) {
    notifyWarning('좌표 없음', '선택한 항목 중 유효한 GPS 좌표를 찾지 못했습니다.')
    return
  }

  const waypoints = selectedItems.map((item) => {
    const lat = Number(item.lat)
    const lng = Number(item.lng)
    const tsSource = item.updated_at || item.created_at
    const tst = (tsSource ? Math.floor(new Date(tsSource).getTime() / 1000) : 0) || Math.floor(Date.now() / 1000)
    const title = getRowEditTitle(item.id, item.title).trim() || item.title || '지오펜스 장소'
    const rad = getRowRadius(item.id, item.radius) || DEFAULT_RADIUS_METERS

    return {
      _type: 'waypoint',
      tst,
      lat,
      lon: lng,
      rad,
      desc: title
    }
  })

  const payload = {
    _type: 'waypoints',
    waypoints
  }

  const jsonStr = JSON.stringify(payload, null, 2)
  const blob = new Blob([jsonStr], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const today = getTodayKst()
  a.download = `owntracks_regions_${today}.otrw`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)

  notifySuccess(
    'OwnTracks 지오펜스 내보내기 완료',
    `${waypoints.length}개 장소가 owntracks_regions_${today}.otrw 파일로 다운로드되었습니다.`
  )
}

const runReGeocode = async () => {
  isReGeocoding.value = true
  reGeocodeMsg.value = '저장된 위치 기준으로 타임라인 장소명을 일괄 반영 중입니다...'
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/sync/re-geocode', {
      method: 'POST'
    })
    reGeocodeMsg.value = res.message
    await refreshCacheStats()
    await refreshCacheTable()
    notifySuccess('장소명 일괄 반영 완료', res.message)
  } catch (err) {
    notifyError('장소명 반영 오류', getErrorMessage(err))
  } finally {
    isReGeocoding.value = false
  }
}
</script>

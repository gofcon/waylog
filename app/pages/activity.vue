<template>
  <div class="max-w-7xl mx-auto space-y-5">
    <!-- 헤더 영역 -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <UIcon name="i-lucide-activity" class="text-xl" />
          </div>
          <div>
            <h1 class="text-xl sm:text-2xl font-bold tracking-tight">활동 내역 & 일기 연동</h1>
            <p class="text-xs text-slate-400">수집된 위치 타임라인과 웹 탐색 기록을 검토하고, 일기 본문에 즉시 반영합니다.</p>
          </div>
        </div>

        <!-- 필터 컨트롤 (가족, 날짜 및 미반영 필터) -->
        <div class="flex flex-wrap items-center gap-2">
          <!-- 가족 구성원 선택 필터 -->
          <div class="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
            <UIcon name="i-lucide-users" class="text-slate-400 text-sm" />
            <select
              v-model="selectedUserId"
              class="bg-transparent border-none text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="all">🏢 전체 구성원</option>
              <option
                v-for="member in (data?.familyMembers || [])"
                :key="member.id"
                :value="member.id"
              >
                👤 {{ member.name || member.email?.split('@')[0] }} ({{ member.role || 'member' }})
              </option>
              <option value="unassigned">📱 미지정 기기</option>
            </select>
          </div>

          <!-- 특정 날짜 필터 -->
          <div class="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
            <UIcon name="i-lucide-calendar" class="text-slate-400 text-sm" />
            <input
              type="date"
              :value="effectiveDate"
              @input="onDateInput"
              class="bg-transparent border-none text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
            />
            <button
              v-if="effectiveDate"
              @click="clearDateFilter"
              class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 ml-1"
              title="날짜 필터 초기화(전체 날짜)"
            >
              <UIcon name="i-lucide-x" class="text-xs" />
            </button>
          </div>

          <!-- 미반영 항목만 보기 토글 버튼 -->
          <UButton
            :color="onlyUnreflected ? 'primary' : 'neutral'"
            :variant="onlyUnreflected ? 'solid' : 'outline'"
            size="sm"
            icon="i-lucide-filter"
            @click="onlyUnreflected = !onlyUnreflected"
          >
            {{ onlyUnreflected ? '미반영 항목만 보는 중' : '미반영 항목만 필터' }}
          </UButton>

          <!-- 정렬 순서 토글 버튼 (오름차순 / 내림차순) -->
          <UButton
            :color="sortOrder === 'asc' ? 'primary' : 'neutral'"
            :variant="sortOrder === 'asc' ? 'subtle' : 'outline'"
            size="sm"
            :icon="sortOrder === 'asc' ? 'i-lucide-arrow-up-narrow-wide' : 'i-lucide-arrow-down-wide-narrow'"
            @click="toggleSortOrder"
            :title="sortOrder === 'asc' ? '시간 오름차순 (아침→저녁)' : '시간 내림차순 (최신순)'"
          >
            {{ sortOrder === 'asc' ? '시간순 (오름차순)' : '최신순 (내림차순)' }}
          </UButton>

          <!-- OCI GPS 중계기 실시간 동기화 버튼 -->
          <UButton
            color="primary"
            variant="solid"
            size="sm"
            icon="i-lucide-satellite"
            :loading="isSyncingRelay"
            @click="triggerRelaySync"
            title="OCI 클라우드에 수집된 스마트폰 실시간 위치 좌표를 당겨옵니다"
          >
            GPS 동기화
          </UButton>
        </div>
      </div>

      <!-- 탭 네비게이션 (타임라인 vs 웹 탐색) -->
      <div class="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pt-2 text-sm font-semibold">
        <button
          @click="changeTab('timeline')"
          :class="[
            'flex items-center gap-2 pb-2.5 px-3 border-b-2 transition-colors',
            activeTab === 'timeline'
              ? 'border-primary-500 text-primary-600 dark:text-primary-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          ]"
        >
          <UIcon name="i-lucide-map-pin" class="text-base" />
          <span>위치 / 이동 타임라인</span>
        </button>

        <button
          @click="changeTab('browse')"
          :class="[
            'flex items-center gap-2 pb-2.5 px-3 border-b-2 transition-colors',
            activeTab === 'browse'
              ? 'border-primary-500 text-primary-600 dark:text-primary-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          ]"
        >
          <UIcon name="i-lucide-globe" class="text-base" />
          <span>웹 브라우징 기록</span>
        </button>
      </div>
    </div>

    <!-- 로딩 스켈레톤 상태 -->
    <div v-if="pending" class="py-16 text-center text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
      <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
      <p class="text-sm font-medium">활동 내역을 불러오는 중입니다...</p>
    </div>

    <!-- 1. 위치 / 이동 타임라인 탭: 2단 분할 레이아웃 (사이드바 리스트 + 우측 전체 경로 지도) -->
    <div v-else-if="activeTab === 'timeline'" class="flex flex-col lg:flex-row gap-4 items-start">
      <!-- 좌측 사이드바: 장소 리스트 및 반영 조작 -->
      <div class="w-full lg:w-[420px] xl:w-[460px] shrink-0 flex flex-col gap-3">
        <!-- 일괄 선택 및 반영 바 -->
        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-sm flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <label class="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                :checked="isAllSelected"
                @change="toggleSelectAll"
                class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
              />
              <span>전체 ({{ currentList.length }}건)</span>
            </label>

            <!-- 15분 이상 머문 방문지 선택 버튼 -->
            <UButton
              size="xs"
              color="primary"
              variant="subtle"
              icon="i-lucide-clock"
              :disabled="longStayVisitList.length === 0"
              @click="selectLongStayVisits"
              :title="'머무르는 시간 15분 이상 미반영 방문지 ' + longStayVisitList.length + '건만 선택'"
            >
              15분+ 방문지 ({{ longStayVisitList.length }}건)
            </UButton>

            <span v-if="selectedIds.length > 0" class="text-[11px] text-primary-600 dark:text-primary-400 font-bold">
              선택 {{ selectedIds.length }}개
            </span>
          </div>

          <div class="flex items-center gap-1.5 flex-wrap">
            <UButton
              color="primary"
              icon="i-lucide-sparkles"
              size="xs"
              :disabled="selectedIds.length === 0"
              :loading="isApplying"
              @click="applySelectedToJournal"
            >
              선택 반영
            </UButton>

            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-undo-2"
              size="xs"
              :disabled="selectedIds.length === 0"
              :loading="isUnapplying"
              @click="unapplySelectedFromJournal"
            >
              선택 취소
            </UButton>

            <UButton
              color="error"
              variant="outline"
              icon="i-lucide-trash-2"
              size="xs"
              :disabled="selectedIds.length === 0"
              :loading="isDeleting"
              @click="deleteSelectedItems"
            >
              선택 삭제
            </UButton>
          </div>
        </div>

        <!-- 빈 목록 안내 -->
        <div v-if="currentList.length === 0" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-slate-400">
          <UIcon name="i-lucide-map-pin-off" class="text-3xl mb-2 text-slate-300 dark:text-slate-600" />
          <p class="font-medium text-sm">해당 조건의 위치 기록이 없습니다.</p>
          <p class="text-xs text-slate-500 mt-1">날짜 필터를 변경하거나 설정을 확인해보세요.</p>
        </div>

        <!-- 사이드바 위치 카드 스크롤 목록 -->
        <div v-else class="max-h-[calc(100vh-270px)] min-h-[460px] overflow-y-auto pr-1 space-y-2.5 custom-scrollbar">
          <div
            v-for="item in currentList"
            :key="item.id"
            :id="`activity-card-${item.id}`"
            @click="selectItem(item)"
            :class="[
              'bg-white dark:bg-slate-900 border rounded-2xl p-3.5 shadow-sm cursor-pointer transition-all flex items-start gap-3',
              focusedItemId === item.id
                ? 'border-primary-500 ring-2 ring-primary-500/20 bg-primary-50/10 dark:bg-primary-950/20'
                : selectedIds.includes(item.id)
                ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/10 dark:bg-indigo-950/10'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            ]"
          >
            <!-- 체크박스 -->
            <input
              type="checkbox"
              :value="item.id"
              v-model="selectedIds"
              @click.stop
              class="w-4 h-4 mt-1 rounded text-primary-600 focus:ring-primary-500 shrink-0 cursor-pointer"
            />

            <!-- 번호 배지 또는 위치 아이콘 -->
            <div
              v-if="routeIndexMap.has(item.id)"
              class="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold text-white shadow-xs mt-0.5"
              :style="{ backgroundColor: routeIndexMap.get(item.id)?.color }"
              :title="`#${routeIndexMap.get(item.id)?.index} ${routeIndexMap.get(item.id)?.desc}`"
            >
              {{ routeIndexMap.get(item.id)?.index }}
            </div>
            <div
              v-else
              class="w-7 h-7 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0 text-xs mt-0.5"
            >
              <UIcon :name="item.is_activity ? 'i-lucide-navigation' : 'i-lucide-map-pin'" />
            </div>

            <!-- 내용 본문 -->
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <!-- 노드 번호 및 상태 배지 -->
                <span
                  v-if="routeIndexMap.has(item.id)"
                  class="text-[10px] font-extrabold px-1.5 py-0.2 rounded border inline-flex items-center gap-1"
                  :style="{
                    color: routeIndexMap.get(item.id)?.color,
                    borderColor: routeIndexMap.get(item.id)?.color + '40',
                    backgroundColor: routeIndexMap.get(item.id)?.color + '15'
                  }"
                  :title="routeIndexMap.get(item.id)?.desc"
                >
                  <UIcon v-if="routeIndexMap.get(item.id)?.icon" :name="routeIndexMap.get(item.id)!.icon!" class="text-[11px]" />
                  노드 #{{ routeIndexMap.get(item.id)?.index }} · {{ routeIndexMap.get(item.id)?.badgeText }}
                </span>

                <span class="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                  {{ formatDateTime(item.timestamp) }}
                </span>
                <span class="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {{ item.journal_date }}
                </span>

                <!-- 가족 구성원 / 기기 배지 -->
                <span
                  v-if="item.user_name || item.device_name"
                  class="text-[10px] font-bold px-1.5 py-0.2 rounded text-white inline-flex items-center gap-1 shadow-xs"
                  :style="{ backgroundColor: item.device_color || '#4f46e5' }"
                >
                  <UIcon name="i-lucide-user" class="text-[10px]" />
                  <span>{{ item.user_name || item.device_name }}</span>
                  <span v-if="item.user_name && item.device_name && item.user_name !== item.device_name" class="opacity-85 font-normal text-[9px]">
                    ({{ item.device_name }})
                  </span>
                </span>

                <!-- 반영 상태 배지 -->
                <span
                  v-if="item.isIncludedInJournal"
                  class="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 ml-auto"
                >
                  <UIcon name="i-lucide-check-circle-2" class="text-[11px]" /> 반영됨
                </span>
                <span
                  v-else
                  class="inline-flex items-center text-[10px] font-medium px-1.5 py-0.2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-200 dark:border-slate-700 ml-auto"
                >
                  미반영
                </span>
              </div>

              <!-- 장소명 / 제목 (사용자 표시명 우선 표출) -->
              <div class="mt-1">
                <p class="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {{ item.custom_title || item.title }}
                </p>
                <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-slate-400 truncate">
                  (원본: {{ item.title }})
                </p>
              </div>

              <!-- 주소 / 설명 -->
              <p v-if="item.description" class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {{ item.description }}
              </p>

              <!-- 카드 하단 버튼들 -->
              <div class="flex items-center justify-between gap-1.5 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <div class="flex items-center gap-1">
                  <!-- 일기 반영 / 취소 -->
                  <UButton
                    v-if="!item.isIncludedInJournal"
                    size="xs"
                    color="primary"
                    variant="subtle"
                    icon="i-lucide-plus"
                    :loading="applyingItemId === item.id"
                    @click.stop="applySingleItem(item)"
                    title="이 장소를 일기에 반영"
                  >
                    일기 반영
                  </UButton>

                  <UButton
                    v-else
                    size="xs"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-undo-2"
                    :loading="unapplyingItemId === item.id"
                    @click.stop="unapplySingleItem(item)"
                    title="일기 및 타임라인에서 제외(반영 취소)"
                  >
                    반영 취소
                  </UButton>

                  <!-- 수정 버튼 -->
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-pencil"
                    @click.stop="openEditModal(item)"
                    title="정보 수정 (표시명, 시간, 설명 등)"
                  >
                    수정
                  </UButton>

                  <!-- 삭제 버튼 -->
                  <UButton
                    size="xs"
                    color="error"
                    variant="ghost"
                    icon="i-lucide-trash-2"
                    :loading="deletingItemId === item.id"
                    @click.stop="deleteSingleItem(item)"
                    title="항목 삭제"
                  />
                </div>

                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-calendar-days"
                  @click.stop="goToJournal(item.journal_date)"
                  title="해당 날짜 일기 보기"
                >
                  일기
                </UButton>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 우측 메인 영역: 전체 경로 Map -->
      <div class="flex-1 min-w-0 w-full min-h-[500px] lg:h-[calc(100vh-270px)] sticky top-4">
        <ClientOnly>
          <ActivityRouteMap
            :items="currentList"
            :selected-id="focusedItemId"
            :selected-date="effectiveDate"
            :all-dates="data?.allDates"
            @select="handleMapSelect"
            @update:selected-date="onMapDateUpdate"
            @location-updated="handleLocationUpdated"
          />
          <template #fallback>
            <div class="h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col items-center justify-center text-slate-400">
              <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
              <p class="text-xs font-medium">지도 컴포넌트를 불러오는 중입니다...</p>
            </div>
          </template>
        </ClientOnly>
      </div>
    </div>

    <!-- 2. 웹 브라우징 기록 탭: 전체 너비 목록 레이아웃 -->
    <div v-else class="space-y-4">
      <!-- 일괄 선택 및 액션 바 -->
      <div class="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-sm">
        <div class="flex items-center gap-3">
          <label class="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              :checked="isAllSelected"
              @change="toggleSelectAll"
              class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500"
            />
            <span>전체 선택 (총 {{ currentList.length }}건)</span>
          </label>

          <span v-if="selectedIds.length > 0" class="text-xs text-primary-600 dark:text-primary-400 font-bold">
            {{ selectedIds.length }}개 선택됨
          </span>
        </div>

        <div class="flex items-center gap-2">
          <UButton
            color="primary"
            icon="i-lucide-sparkles"
            size="sm"
            :disabled="selectedIds.length === 0"
            :loading="isApplying"
            @click="applySelectedToJournal"
          >
            선택한 {{ selectedIds.length }}개 항목 일기 반영
          </UButton>

          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-undo-2"
            size="sm"
            :disabled="selectedIds.length === 0"
            :loading="isUnapplying"
            @click="unapplySelectedFromJournal"
          >
            선택 항목 반영 취소
          </UButton>

          <UButton
            color="error"
            variant="outline"
            icon="i-lucide-trash-2"
            size="sm"
            :disabled="selectedIds.length === 0"
            :loading="isDeleting"
            @click="deleteSelectedItems"
          >
            선택 삭제
          </UButton>
        </div>
      </div>

      <!-- 빈 목록 안내 -->
      <div v-if="currentList.length === 0" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center text-slate-400">
        <UIcon name="i-lucide-globe" class="text-3xl mb-2 text-slate-300 dark:text-slate-600" />
        <p class="font-medium text-sm">해당 조건의 웹 브라우징 기록이 없습니다.</p>
        <p class="text-xs text-slate-500 mt-1">크롬 동기화를 진행하거나 다른 날짜 필터를 확인해보세요.</p>
      </div>

      <!-- 웹 탐색 항목 카드 목록 -->
      <div v-else class="space-y-3">
        <div
          v-for="item in currentList"
          :key="item.id"
          :class="[
            'bg-white dark:bg-slate-900 border rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3 transition-all',
            selectedIds.includes(item.id)
              ? 'border-primary-500 bg-primary-50/10 dark:bg-primary-950/10 ring-1 ring-primary-500'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
          ]"
        >
          <div class="flex items-start gap-3 flex-1 min-w-0">
            <input
              type="checkbox"
              :value="item.id"
              v-model="selectedIds"
              class="w-4 h-4 mt-1 rounded text-primary-600 focus:ring-primary-500 shrink-0"
            />

            <div class="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 text-sm mt-0.5">
              <UIcon name="i-lucide-globe" />
            </div>

            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                  {{ formatDateTime(item.timestamp) }}
                </span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {{ item.journal_date }}
                </span>

                <span
                  v-if="item.isIncludedInJournal"
                  class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"
                >
                  <UIcon name="i-lucide-check-circle-2" class="text-xs" /> 일기 반영됨
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700"
                >
                  미반영
                </span>
              </div>

              <!-- 웹 페이지 제목 (표시명 우선 표출) -->
              <div class="mt-1">
                <p class="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {{ item.custom_title || item.title }}
                </p>
                <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-slate-400 truncate">
                  (원본: {{ item.title }})
                </p>
              </div>

              <!-- URL 링크 -->
              <div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                <a
                  :href="item.description"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="hover:underline text-blue-500 truncate inline-flex items-center gap-1"
                >
                  <UIcon name="i-lucide-external-link" class="text-[10px] shrink-0" />
                  <span class="truncate">{{ item.description }}</span>
                </a>
              </div>
            </div>
          </div>

          <!-- 우측 액션 버튼들 -->
          <div class="flex items-center gap-1.5 shrink-0">
            <UButton
              v-if="!item.isIncludedInJournal"
              size="xs"
              color="primary"
              variant="subtle"
              icon="i-lucide-plus"
              :loading="applyingItemId === item.id"
              @click="applySingleItem(item)"
              title="이 항목을 해당 날짜의 일기 본문에 추가"
            >
              일기 반영
            </UButton>

            <UButton
              v-else
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-undo-2"
              :loading="unapplyingItemId === item.id"
              @click="unapplySingleItem(item)"
              title="이 항목을 일기 및 타임라인에서 제외(반영 취소)"
            >
              반영 취소
            </UButton>

            <!-- 수정 버튼 -->
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-pencil"
              @click.stop="openEditModal(item)"
              title="정보 수정"
            >
              수정
            </UButton>

            <!-- 삭제 버튼 -->
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              :loading="deletingItemId === item.id"
              @click.stop="deleteSingleItem(item)"
              title="항목 삭제"
            />

            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-arrow-right"
              @click="goToJournal(item.journal_date)"
              title="해당 날짜 일기 화면으로 이동"
            >
              일기 보기
            </UButton>
          </div>
        </div>
      </div>
    </div>

    <!-- 노드 위치 이동 완료 알림 토스트 -->
    <Transition
      enter-active-class="transition duration-300 ease-out"
      enter-from-class="transform translate-y-3 opacity-0"
      enter-to-class="transform translate-y-0 opacity-100"
      leave-active-class="transition duration-200 ease-in"
      leave-from-class="transform translate-y-0 opacity-100"
      leave-to-class="transform translate-y-3 opacity-0"
    >
      <div
        v-if="toastMessage"
        class="fixed bottom-6 right-6 z-50 bg-slate-900/95 text-white dark:bg-white dark:text-slate-900 px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 text-xs font-semibold border border-slate-700/60 dark:border-slate-200 backdrop-blur-md max-w-md"
      >
        <div class="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 dark:text-emerald-600 flex items-center justify-center shrink-0">
          <UIcon name="i-lucide-check" class="text-sm stroke-[3]" />
        </div>
        <div class="flex-1 min-w-0">
          <div class="text-[10px] text-emerald-400 dark:text-emerald-600 font-extrabold uppercase tracking-wider">노드 위치 이동 완료</div>
          <div class="truncate font-medium text-slate-100 dark:text-slate-800">{{ toastMessage }}</div>
        </div>
        <button
          @click="toastMessage = null"
          class="text-slate-400 hover:text-white dark:hover:text-slate-900 p-1 rounded-lg transition-colors cursor-pointer"
        >
          <UIcon name="i-lucide-x" class="text-xs" />
        </button>
      </div>
    </Transition>

    <!-- 활동 정보 수정 팝업 모달 -->
    <EditEventModal
      :is-open="isEditModalOpen"
      :event-data="editingItem"
      @close="isEditModalOpen = false"
      @updated="onItemUpdated"
    />
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { getNodeColorInfo } from '~/utils/nodeColor';

const route = useRoute();
const router = useRouter();
const { currentColor } = useActivityTheme();

const activeTab = ref<'timeline' | 'browse'>('timeline');

// URL 쿼리에 지정된 날짜가 있으면 해당 날짜 사용, 없으면 스마트 날짜('auto': 오늘 또는 최신 기록일)로 조회
const selectedDate = ref<string>((route.query.date as string) || 'auto');
const onlyUnreflected = ref(false);
const sortOrder = ref<'asc' | 'desc'>('asc');

// 화면 입력기 및 지도에 바인딩할 유효 날짜 (auto 상태일 때는 서버가 결정한 selectedDate 반영)
const effectiveDate = computed(() => {
  if (selectedDate.value === 'auto') {
    return data.value?.selectedDate || '';
  }
  return selectedDate.value;
});

const onDateInput = (e: Event) => {
  const target = e.target as HTMLInputElement;
  selectedDate.value = target.value;
};

const clearDateFilter = () => {
  selectedDate.value = '';
};

const onMapDateUpdate = (newDate: string) => {
  selectedDate.value = newDate;
};

const toggleSortOrder = () => {
  sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
};

const selectedIds = ref<string[]>([]);
const focusedItemId = ref<string | null>(null);

const isApplying = ref(false);
const applyingItemId = ref<string | null>(null);

const isUnapplying = ref(false);
const unapplyingItemId = ref<string | null>(null);

const isSyncingRelay = ref(false);
const triggerRelaySync = async () => {
  isSyncingRelay.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string; totalPoints: number }>('/api/sync/relay', {
      method: 'POST'
    });
    alert(res.message);
    if (res.totalPoints > 0) {
      selectedDate.value = dayjs().format('YYYY-MM-DD');
    }
    await refresh();
  } catch (err: any) {
    alert(`GPS 동기화 실패: ${err.data?.message || err.message || '서버 연결 오류'}`);
  } finally {
    isSyncingRelay.value = false;
  }
};

const selectedUserId = ref('all');

// 활동 목록 API 호출 (반응형 쿼리)
const { data, pending, refresh } = await useFetch(() => '/api/activities', {
  query: {
    type: activeTab,
    date: selectedDate,
    today: () => dayjs().format('YYYY-MM-DD'),
    unreflected: onlyUnreflected,
    sort: sortOrder,
    userId: selectedUserId
  },
  watch: [activeTab, selectedDate, onlyUnreflected, sortOrder, selectedUserId]
});

const currentList = computed(() => {
  const list = (data.value?.activities || []).slice();
  return list.sort((a: any, b: any) => {
    const timeA = new Date(a.timestamp).getTime();
    const timeB = new Date(b.timestamp).getTime();
    return sortOrder.value === 'asc' ? timeA - timeB : timeB - timeA;
  });
});

// 머무르는 시간(duration_minutes)이 15분 이상인 미반영 방문지 목록 (move 모드 등에서 주요 방문지 자동 추출)
const longStayVisitList = computed(() => {
  return currentList.value.filter((item: any) => {
    const isVisit = !item.is_activity && !item.is_path;
    const duration = item.duration_minutes ?? 0;
    return isVisit && duration >= 15 && !item.isIncludedInJournal;
  });
});

// 15분 이상 머문 방문지만 선택
const selectLongStayVisits = () => {
  selectedIds.value = longStayVisitList.value.map((item: any) => item.id);
};

// 타임라인 목록 로드 또는 날짜 변경 시 15분 이상 체류 방문지를 자동으로 '선택 반영' 대상(selectedIds)으로 기본 설정
watch(
  () => currentList.value,
  () => {
    if (activeTab.value === 'timeline') {
      selectedIds.value = longStayVisitList.value.map((item: any) => item.id);
    }
  },
  { immediate: true }
);

// 탭 변경
const changeTab = (tab: 'timeline' | 'browse') => {
  activeTab.value = tab;
  focusedItemId.value = null;
  if (tab === 'timeline') {
    selectedIds.value = longStayVisitList.value.map((item: any) => item.id);
  } else {
    selectedIds.value = [];
  }
};

// 지도 경로 포인트 번호 매핑 (일자별로 묶고 일자 내 시간순 #1, #2, ... 순번 부여 및 체류시간별 색상 계산)
const routeIndexMap = computed(() => {
  const map = new Map<string, {
    index: number;
    isStart: boolean;
    isEnd: boolean;
    totalInDay: number;
    color: string;
    badgeBg: string;
    badgeText: string;
    label: string;
    desc: string;
    durationMinutes: number;
    isActivity?: boolean;
    icon?: string;
  }>();

  // 유효 좌표 항목을 일자(YYYY-MM-DD)별로 그룹화
  const groups = new Map<string, any[]>();
  for (const item of currentList.value) {
    const lat = typeof item.lat === 'number' ? item.lat : parseFloat(item.lat);
    const lng = typeof item.lng === 'number' ? item.lng : parseFloat(item.lng);
    if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
      const dateKey = item.journal_date || (item.timestamp ? item.timestamp.split('T')[0] : '');
      if (!groups.has(dateKey)) groups.set(dateKey, []);
      groups.get(dateKey)!.push(item);
    }
  }

  // 각 일자 내에서 시간순(오름차순) 정렬 후 #1, #2... 배지 및 색상 부여
  for (const [_, list] of groups.entries()) {
    list.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    list.forEach((item, idx) => {
      const isStart = idx === 0;
      const isEnd = idx === list.length - 1 && list.length > 1;

      // 머문 시간(체류 시간) 또는 이동 시간
      const durationMins = item.duration_minutes ?? 0;

      const colorInfo = getNodeColorInfo(
        isStart,
        isEnd,
        durationMins,
        item.is_activity,
        item.activity_type,
        item.distance_meters,
        currentColor.value
      );

      map.set(item.id, {
        index: idx + 1,
        isStart,
        isEnd,
        totalInDay: list.length,
        color: colorInfo.color,
        badgeBg: colorInfo.badgeBg,
        badgeText: colorInfo.badgeText,
        label: colorInfo.label,
        desc: colorInfo.desc,
        durationMinutes: durationMins,
        isActivity: colorInfo.isActivity,
        icon: colorInfo.icon
      });
    });
  }
  return map;
});

// 카드 클릭 시 지도 포커스 동기화
const selectItem = (item: any) => {
  focusedItemId.value = item.id;
};

// 지도 마커 클릭 시 사이드바 카드 포커스 및 스크롤 동기화
const handleMapSelect = (itemId: string) => {
  focusedItemId.value = itemId;
  nextTick(() => {
    const el = document.getElementById(`activity-card-${itemId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
};

const isAllSelected = computed(() => {
  if (currentList.value.length === 0) return false;
  return currentList.value.every((item: any) => selectedIds.value.includes(item.id));
});

const toggleSelectAll = () => {
  if (isAllSelected.value) {
    selectedIds.value = [];
  } else {
    selectedIds.value = currentList.value.map((item: any) => item.id);
  }
};

const formatDateTime = (ts: string) => {
  if (!ts) return '';
  return dayjs(ts).format('HH:mm');
};

// 개별 항목 일기 반영
const applySingleItem = async (item: any) => {
  applyingItemId.value = item.id;
  try {
    await $fetch('/api/activities/apply', {
      method: 'POST',
      body: { eventIds: [item.id] }
    });
    await refresh();
  } catch (err: any) {
    alert(`일기 반영 실패: ${err.message}`);
  } finally {
    applyingItemId.value = null;
  }
};

// 선택된 여러 항목 일괄 일기 반영
const applySelectedToJournal = async () => {
  if (selectedIds.value.length === 0) return;
  isApplying.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/activities/apply', {
      method: 'POST',
      body: { eventIds: selectedIds.value }
    });
    alert(res.message);
    selectedIds.value = [];
    await refresh();
  } catch (err: any) {
    alert(`일기 반영 실패: ${err.message}`);
  } finally {
    isApplying.value = false;
  }
};

// 개별 항목 일기 반영 취소
const unapplySingleItem = async (item: any) => {
  if (!confirm(`"${item.title}" 항목을 일기 및 타임라인에서 제외(반영 취소)하시겠습니까?`)) return;
  unapplyingItemId.value = item.id;
  try {
    await $fetch('/api/activities/unapply', {
      method: 'POST',
      body: { eventIds: [item.id] }
    });
    await refresh();
  } catch (err: any) {
    alert(`반영 취소 실패: ${err.message}`);
  } finally {
    unapplyingItemId.value = null;
  }
};

// 선택된 여러 항목 일괄 반영 취소
const unapplySelectedFromJournal = async () => {
  if (selectedIds.value.length === 0) return;
  if (!confirm(`선택한 ${selectedIds.value.length}개 항목을 일기 및 타임라인에서 제외(반영 취소)하시겠습니까?`)) return;
  isUnapplying.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/activities/unapply', {
      method: 'POST',
      body: { eventIds: selectedIds.value }
    });
    alert(res.message);
    selectedIds.value = [];
    await refresh();
  } catch (err: any) {
    alert(`반영 취소 실패: ${err.message}`);
  } finally {
    isUnapplying.value = false;
  }
};

const goToJournal = (dateStr: string) => {
  router.push(`/?date=${dateStr}`);
};

// 1. 노드 위치 이동/수정/삭제 피드백 토스트 메시지
const toastMessage = ref<string | null>(null);
let toastTimer: any = null;

const showToast = (msg: string) => {
  toastMessage.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMessage.value = null;
  }, 4500);
};

const handleLocationUpdated = (updatedEvent: any) => {
  if (!updatedEvent || !updatedEvent.id) return;

  // data.value.activities 에서 해당 아이템 속성 즉시 갱신 (사이드바 카드 즉각 반영)
  if (data.value && Array.isArray(data.value.activities)) {
    const target = data.value.activities.find((a: any) => a.id === updatedEvent.id);
    if (target) {
      target.lat = updatedEvent.lat;
      target.lng = updatedEvent.lng;
      target.title = updatedEvent.title;
      target.description = updatedEvent.description;
      if (updatedEvent.custom_title !== undefined) target.custom_title = updatedEvent.custom_title;
    }
  }

  showToast(`[${updatedEvent.custom_title || updatedEvent.title}] (으)로 위치 및 주소가 자동 갱신되었습니다.`);
  refresh();
};

// 2. 활동 정보 수정 모달 상태 및 핸들러
const isEditModalOpen = ref(false);
const editingItem = ref<any | null>(null);

const openEditModal = (item: any) => {
  editingItem.value = { ...item };
  isEditModalOpen.value = true;
};

const onItemUpdated = (updatedEvent?: any) => {
  if (updatedEvent && data.value && Array.isArray(data.value.activities)) {
    const target = data.value.activities.find((a: any) => a.id === updatedEvent.id);
    if (target) {
      target.custom_title = updatedEvent.custom_title;
      target.title = updatedEvent.title;
      target.description = updatedEvent.description;
      target.category = updatedEvent.category;
      target.timestamp = updatedEvent.timestamp;
      target.amount = updatedEvent.amount;
    }
  }
  const display = updatedEvent?.custom_title || updatedEvent?.title || '항목';
  showToast(`[${display}] 정보가 성공적으로 수정되었습니다.`);
  refresh();
};

// 3. 활동 삭제 (개별 삭제 및 선택 일괄 삭제)
const deletingItemId = ref<string | null>(null);
const isDeleting = ref(false);

const deleteSingleItem = async (item: any) => {
  const name = item.custom_title || item.title;
  if (!confirm(`"${name}" 항목을 완전히 삭제하시겠습니까?\n(일기 본문에 이미 반영된 내용도 함께 제거됩니다.)`)) return;

  deletingItemId.value = item.id;
  try {
    await $fetch(`/api/events/${item.id}?permanent=true`, {
      method: 'DELETE'
    });
    showToast(`"${name}" 항목이 삭제되었습니다.`);
    selectedIds.value = selectedIds.value.filter(id => id !== item.id);
    await refresh();
  } catch (err: any) {
    alert(`삭제 실패: ${err.message}`);
  } finally {
    deletingItemId.value = null;
  }
};

const deleteSelectedItems = async () => {
  if (selectedIds.value.length === 0) return;
  if (!confirm(`선택한 ${selectedIds.value.length}개 항목을 완전히 삭제하시겠습니까?\n(일기 본문에 이미 반영된 내용도 함께 제거됩니다.)`)) return;

  isDeleting.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string; deletedCount: number }>('/api/events/batch-delete', {
      method: 'POST',
      body: { ids: selectedIds.value }
    });
    showToast(res.message);
    selectedIds.value = [];
    await refresh();
  } catch (err: any) {
    alert(`삭제 실패: ${err.message}`);
  } finally {
    isDeleting.value = false;
  }
};
</script>

<template>
  <div class="p-3 sm:p-5 lg:p-6 space-y-4">
    <!-- 상단 캘린더 네비게이션 & 일자 요약 -->
    <CalendarNav
      v-model="currentDate"
      :has-journal="!!journalData?.content"
      :event-count="eventsList.length"
      :total-expense="totalDailyExpense"
    />

    <!-- 로딩 스켈레톤 상태 -->
    <div v-if="pending" class="py-16 text-center text-slate-400">
      <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
      <p class="text-sm font-medium">데이터를 불러오는 중입니다...</p>
    </div>

    <!-- 3단 대시보드 그리드 레이아웃 -->
    <div v-else class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <!-- 좌측: 타임라인 (시간대별 활동 / 결제 / 방문 장소) -->
      <div class="lg:col-span-4 xl:col-span-3">
        <TimelineView
          :events="eventsList"
          :current-date="currentDate"
          @refresh="refreshData"
          @open-add-modal="isAddModalOpen = true"
        />
      </div>

      <!-- 중앙: 마크다운 일기 에디터 & 실시간 미리보기 -->
      <div class="lg:col-span-8 xl:col-span-6">
        <MarkdownEditor
          :journal="journalData"
          :events="eventsList"
          :current-date="currentDate"
          @saved="refreshData"
        />
      </div>

      <!-- 우측: 컨텍스트 패널 (지도 경로 + 지출/활동 분석) -->
      <div class="lg:col-span-12 xl:col-span-3 space-y-4">
        <!-- 지도 경로 프리뷰 -->
        <ClientOnly>
          <MapPreview :events="eventsList" @refresh="refreshData" />
          <template #fallback>
            <div class="h-[220px] bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse"></div>
          </template>
        </ClientOnly>

        <!-- 지출 & 웹탐색 요약 분석 -->
        <ContextSummary :events="eventsList" />
      </div>
    </div>

    <!-- 이벤트 수동 추가 모달 -->
    <AddEventModal
      :is-open="isAddModalOpen"
      :current-date="currentDate"
      @close="isAddModalOpen = false"
      @added="refreshData"
    />
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import type { Journal, TimelineEvent } from '#shared/types/domain';

// 기본 선택 날짜: 쿼리 파라미터 우선 (없으면 오늘 날짜)
const route = useRoute();
const currentDate = ref((route.query.date as string) || dayjs().format('YYYY-MM-DD'));
const isAddModalOpen = ref(false);

watch(() => route.query.date, (newDate) => {
  if (newDate && typeof newDate === 'string') {
    currentDate.value = newDate;
  }
});

// 해당 날짜의 일기 및 타임라인 데이터 패치
const { data, pending, refresh } = await useFetch<{ journal: Journal; events: TimelineEvent[] }>(
  () => `/api/journal/${currentDate.value}`,
  { watch: [currentDate] }
);

const journalData = computed<Partial<Journal>>(() => data.value?.journal || {});
const eventsList = computed<TimelineEvent[]>(() => data.value?.events || []);

const totalDailyExpense = computed(() => {
  return eventsList.value.reduce((acc, curr) => acc + (curr.amount || 0), 0);
});

const refreshData = async () => {
  await refresh();
};
</script>

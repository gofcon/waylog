<template>
  <NuxtLayout name="default">
    <!-- Left 패널: 시간대별 타임라인 -->
    <template #left>
      <div class="p-3">
        <TimelineView
          :events="eventsList"
          :current-date="currentDate"
          @refresh="refreshData"
          @open-add-modal="isAddModalOpen = true"
        />
      </div>
    </template>

    <!-- Main 영역: 일자 요약 + 마크다운 일기 에디터 -->
    <div class="p-3 sm:p-5 space-y-4">
      <CalendarNav
        :model-value="currentDate"
        :has-journal="!!journalData?.content"
        :event-count="eventsList.length"
        :total-expense="totalDailyExpense"
      />

      <div v-if="pending" class="py-16 text-center text-slate-400">
        <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
        <p class="text-sm font-medium">데이터를 불러오는 중입니다...</p>
      </div>

      <MarkdownEditor
        v-else
        :journal="journalData"
        :events="eventsList"
        :current-date="currentDate"
        @saved="refreshData"
      />

      <!-- 이벤트 수동 추가 모달 -->
      <AddEventModal
        :is-open="isAddModalOpen"
        :current-date="currentDate"
        @close="isAddModalOpen = false"
        @added="refreshData"
      />
    </div>

    <!-- Right 패널: 지도 경로 프리뷰 + 지출/활동 분석 -->
    <template #right>
      <div class="p-3 space-y-4">
        <ClientOnly>
          <MapPreview :events="eventsList" @refresh="refreshData" />
          <template #fallback>
            <div class="h-[220px] bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse"></div>
          </template>
        </ClientOnly>

        <ContextSummary :events="eventsList" />
      </div>
    </template>
  </NuxtLayout>
</template>

<script setup lang="ts">
import type { Journal, TimelineEvent } from '#shared/types/domain';

definePageMeta({
  layout: false
});

usePagePanels({ left: true, right: true });

const { selectedDate: currentDate } = useSelectedDate();
const isAddModalOpen = ref(false);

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

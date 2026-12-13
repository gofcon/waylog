<template>
  <div class="h-full overflow-hidden p-3 sm:p-5 flex flex-col gap-4">
    <!-- Left 패널: 시간대별 타임라인 -->
    <AppPanelTeleport to="left">
      <div class="h-full overflow-hidden p-3 flex flex-col">
        <TimelineView
          :events="eventsList"
          :current-date="currentDate"
          @refresh="refreshData"
          @open-add-modal="isAddModalOpen = true"
        />
      </div>
    </AppPanelTeleport>

    <!-- Main 영역: 일자 요약 + 마크다운 일기 에디터 -->
    <CalendarNav
      class="shrink-0"
      :model-value="currentDate"
      :has-journal="!!journalData?.content"
      :event-count="eventsList.length"
      :total-expense="totalDailyExpense"
    />

    <div v-if="pending" class="flex-1 flex flex-col items-center justify-center text-zinc-500 dark:text-zinc-400">
      <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
      <p class="text-sm font-medium">데이터를 불러오는 중입니다...</p>
    </div>

    <div v-else class="flex-1 min-h-0 flex flex-col">
      <MarkdownEditor
        :journal="journalData"
        :events="eventsList"
        :current-date="currentDate"
        @saved="refreshData"
      />
    </div>

    <!-- Right 패널: 지도 경로 프리뷰 + 지출/활동 분석 -->
    <AppPanelTeleport to="right">
      <div class="p-3 space-y-4">
        <MapPreview :events="eventsList" @refresh="refreshData" />
        <ContextSummary :events="eventsList" />
      </div>
    </AppPanelTeleport>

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
import type { Journal, TimelineEvent } from '#shared/types/domain';

definePageMeta({
  panels: {
    left: { open: true, teleport: true, size: 360 },
    right: { open: true, teleport: true, size: 320 }
  }
});

const { selectedDate: currentDate } = useSelectedDate();
const isAddModalOpen = ref(false);

const { data, pending, refresh } = useLazyFetch<{ journal: Journal; events: TimelineEvent[] }>(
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

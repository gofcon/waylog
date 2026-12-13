<template>
  <div class="h-full overflow-hidden p-3 sm:p-5 flex flex-col gap-4">
    <!-- Left 패널: 시간대별 타임라인 -->
    <ClientOnly>
      <Teleport v-if="leftTarget" :to="leftTarget">
        <div class="h-full overflow-hidden p-3 flex flex-col">
          <TimelineView
            :events="eventsList"
            :current-date="currentDate"
            @refresh="refreshData"
            @open-add-modal="isAddModalOpen = true"
          />
        </div>
      </Teleport>
    </ClientOnly>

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
    <ClientOnly>
      <Teleport v-if="rightTarget" :to="rightTarget">
        <div class="p-3 space-y-4">
          <MapPreview :events="eventsList" @refresh="refreshData" />
          <ContextSummary :events="eventsList" />
        </div>
      </Teleport>
    </ClientOnly>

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
    left: { open: true, component: 'WaylogLeftPanel' },
    right: { open: true, component: 'WaylogRightPanel' }
  }
});

const { leftTarget, rightTarget } = usePanelTargets();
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

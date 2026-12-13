<template>
  <div class="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl px-4 py-3 shadow-sm">
    <!-- 선택된 날짜 타이틀 (날짜 변경은 상단 공통 헤더에서 수행) -->
    <div class="flex items-center gap-2.5">
      <div class="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 flex items-center justify-center shrink-0">
        <UIcon name="i-lucide-book-open" class="text-base" />
      </div>
      <div>
        <h1 class="text-sm sm:text-base font-bold text-zinc-800 dark:text-zinc-100 leading-tight">
          {{ formattedDateString }}
        </h1>
        <p class="text-[11px] text-zinc-500 dark:text-zinc-400">상단 헤더에서 날짜를 변경하면 모든 화면에 함께 적용됩니다.</p>
      </div>
    </div>

    <!-- 오늘 통계 요약 배지 -->
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <span
        v-if="hasJournal"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 border border-primary-200 dark:border-primary-800 font-medium"
      >
        <UIcon name="i-lucide-check-circle" class="text-xs" /> 일기 작성됨
      </span>
      <span
        v-else
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border border-zinc-200 dark:border-zinc-700"
      >
        미작성
      </span>

      <span
        v-if="totalExpense > 0"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-medium"
      >
        <UIcon name="i-lucide-credit-card" class="text-xs" /> {{ totalExpense.toLocaleString() }}원
      </span>

      <span
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700 font-medium"
      >
        <UIcon name="i-lucide-activity" class="text-xs" /> 이벤트 {{ eventCount }}건
      </span>

      <NuxtLink to="/calendar" class="ml-1">
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-calendar-days"
          title="월간 캘린더 전체 보기로 이동"
        >
          <span class="hidden md:inline">캘린더</span>
        </UButton>
      </NuxtLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import 'dayjs/locale/ko';

dayjs.locale('ko');

const props = defineProps<{
  modelValue: string;
  hasJournal?: boolean;
  eventCount?: number;
  totalExpense?: number;
}>();

const formattedDateString = computed(() => {
  return dayjs(props.modelValue).format('YYYY년 M월 D일 (ddd)');
});
</script>

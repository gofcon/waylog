<template>
  <div class="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-sm">
    <!-- 날짜 네비게이션 컨트롤 -->
    <div class="flex items-center gap-2 sm:gap-3">
      <UButton
        icon="i-lucide-chevron-left"
        color="neutral"
        variant="subtle"
        size="sm"
        @click="prevDay"
        title="이전 날짜"
      />
      <UButton
        color="primary"
        variant="subtle"
        size="sm"
        @click="goToday"
      >
        오늘
      </UButton>
      <UButton
        icon="i-lucide-chevron-right"
        color="neutral"
        variant="subtle"
        size="sm"
        @click="nextDay"
        title="다음 날짜"
      />

      <!-- 날짜 선택 인풋 -->
      <div class="relative flex items-center">
        <input
          type="date"
          :value="modelValue"
          @change="onDateChange"
          class="bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1 text-sm font-medium focus:ring-2 focus:ring-primary-500 focus:outline-none cursor-pointer"
        />
      </div>

      <!-- 요일 표시 -->
      <span class="text-sm font-semibold text-slate-600 dark:text-slate-300 ml-1 hidden sm:inline">
        {{ formattedDateString }}
      </span>
    </div>

    <!-- 오늘 통계 요약 배지 -->
    <div class="flex items-center gap-2 text-xs">
      <span
        v-if="hasJournal"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 font-medium"
      >
        <UIcon name="i-lucide-check-circle" class="text-xs" /> 일기 작성됨
      </span>
      <span
        v-else
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700"
      >
        미작성
      </span>

      <span
        v-if="totalExpense > 0"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800 font-medium"
      >
        <UIcon name="i-lucide-credit-card" class="text-xs" /> {{ totalExpense.toLocaleString() }}원
      </span>

      <span
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 font-medium"
      >
        <UIcon name="i-lucide-activity" class="text-xs" /> 이벤트 {{ eventCount }}건
      </span>

      <!-- 캘린더 전체보기 바로가기 버튼 -->
      <NuxtLink to="/calendar" class="ml-1">
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-calendar-days"
          title="월간 캘린더 전체 보기로 이동"
        >
          <span class="hidden md:inline">캘린더 전체보기</span>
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
  hasJournal: boolean;
  eventCount: number;
  totalExpense: number;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const formattedDateString = computed(() => {
  if (!props.modelValue) return '';
  return dayjs(props.modelValue).format('YYYY년 M월 D일 (ddd)');
});

const prevDay = () => {
  const prev = dayjs(props.modelValue).subtract(1, 'day').format('YYYY-MM-DD');
  emit('update:modelValue', prev);
};

const nextDay = () => {
  const next = dayjs(props.modelValue).add(1, 'day').format('YYYY-MM-DD');
  emit('update:modelValue', next);
};

const goToday = () => {
  const today = dayjs().format('YYYY-MM-DD');
  emit('update:modelValue', today);
};

const onDateChange = (e: Event) => {
  const target = e.target as HTMLInputElement;
  if (target.value) {
    emit('update:modelValue', target.value);
  }
};
</script>

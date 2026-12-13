<template>
  <div class="space-y-3">
    <!-- 지출 요약 카드 -->
    <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm">
      <div class="flex items-center justify-between pb-2 mb-2 border-b border-zinc-100 dark:border-zinc-800">
        <div class="flex items-center gap-1.5">
          <UIcon name="i-lucide-receipt" class="text-amber-500 text-base" />
          <h3 class="font-bold text-sm">오늘의 지출 분석</h3>
        </div>
        <span class="text-sm font-extrabold text-amber-700 dark:text-amber-300">
          {{ totalExpense.toLocaleString() }}원
        </span>
      </div>

      <div v-if="expenses.length === 0" class="text-xs text-zinc-500 dark:text-zinc-400 py-3 text-center">
        지출 내역이 없습니다.
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="(item, idx) in expenses"
          :key="idx"
          class="flex items-center justify-between text-xs py-1 border-b border-zinc-50 dark:border-zinc-800/40 last:border-none"
        >
          <div class="flex items-center gap-2 truncate">
            <span class="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
              {{ item.timestamp.includes('T') ? item.timestamp.split('T')[1].substring(0, 5) : '' }}
            </span>
            <span class="font-medium text-zinc-700 dark:text-zinc-300 truncate">
              {{ item.title }}
            </span>
          </div>
          <span class="font-semibold text-zinc-900 dark:text-zinc-100 ml-2 shrink-0">
            {{ (item.amount ?? 0).toLocaleString() }}원
          </span>
        </div>
      </div>
    </div>

    <!-- 웹 브라우징 / 활동 요약 카드 -->
    <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm">
      <div class="flex items-center justify-between pb-2 mb-2 border-b border-zinc-100 dark:border-zinc-800">
        <div class="flex items-center gap-1.5">
          <UIcon name="i-lucide-globe" class="text-gof-600 dark:text-gof-300 text-base" />
          <h3 class="font-bold text-sm">웹 탐색 기록</h3>
        </div>
        <span class="text-xs text-zinc-500 dark:text-zinc-400">
          {{ browseEvents.length }}개 페이지
        </span>
      </div>

      <div v-if="browseEvents.length === 0" class="text-xs text-zinc-500 dark:text-zinc-400 py-3 text-center">
        동기화된 웹 탐색 기록이 없습니다.
      </div>

      <div v-else class="space-y-1.5">
        <div
          v-for="(item, idx) in browseEvents.slice(0, 5)"
          :key="idx"
          class="flex items-center justify-between text-xs py-0.5 truncate"
        >
          <a
            :href="item.description || '#'"
            target="_blank"
            rel="noopener noreferrer"
            class="text-zinc-600 dark:text-zinc-300 hover:text-primary-500 truncate flex items-center gap-1.5"
            :title="item.description || undefined"
          >
            <UIcon name="i-lucide-external-link" class="text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0" />
            <span class="truncate">{{ item.title }}</span>
          </a>
        </div>
        <p v-if="browseEvents.length > 5" class="text-[10px] text-zinc-500 dark:text-zinc-400 pt-1 text-right">
          외 {{ browseEvents.length - 5 }}개 페이지 더보기는 타임라인 참조
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { TimelineEvent } from '#shared/types/domain';

const props = defineProps<{
  events: TimelineEvent[];
}>();

const expenses = computed(() => {
  return props.events.filter((e): e is TimelineEvent & { amount: number } => typeof e.amount === 'number' && e.amount > 0);
});

const totalExpense = computed(() => {
  return expenses.value.reduce((acc, curr) => acc + curr.amount, 0);
});

const browseEvents = computed(() => {
  return props.events.filter(e => e.category === 'browse' || e.source === 'chrome');
});
</script>

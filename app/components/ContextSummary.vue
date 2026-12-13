<template>
  <div class="divide-y divide-zinc-200 dark:divide-zinc-800">
    <!-- 지출 요약 -->
    <section class="pb-4 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <IconText
          as="h3"
          icon="i-lucide-receipt"
          icon-class="text-amber-500"
          class="font-bold text-sm"
        >
          오늘의 지출 분석
        </IconText>
        <span class="text-sm font-extrabold text-amber-700 dark:text-amber-300">
          {{ totalExpense.toLocaleString() }}원
        </span>
      </div>

      <div v-if="expenses.length === 0" class="text-xs text-zinc-500 dark:text-zinc-400 py-2 text-center">
        지출 내역이 없습니다.
      </div>

      <div v-else class="divide-y divide-zinc-100 dark:divide-zinc-800/60">
        <div
          v-for="(item, idx) in expenses"
          :key="idx"
          class="flex items-center justify-between text-xs py-1.5"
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
    </section>

    <!-- 웹 브라우징 / 활동 요약 -->
    <section class="pt-4 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <IconText
          as="h3"
          icon="i-lucide-globe"
          icon-class="text-gof-600 dark:text-gof-300"
          class="font-bold text-sm"
        >
          웹 탐색 기록
        </IconText>
        <span class="text-xs text-zinc-500 dark:text-zinc-400">
          {{ browseEvents.length }}개 페이지
        </span>
      </div>

      <div v-if="browseEvents.length === 0" class="text-xs text-zinc-500 dark:text-zinc-400 py-2 text-center">
        동기화된 웹 탐색 기록이 없습니다.
      </div>

      <div v-else class="space-y-1.5">
        <div
          v-for="(item, idx) in browseEvents.slice(0, 5)"
          :key="idx"
          class="flex items-center justify-between text-xs py-0.5 truncate"
        >
          <IconText
            as="a"
            icon="i-lucide-external-link"
            icon-class="size-2.5 text-zinc-500 dark:text-zinc-400"
            :label="item.title"
            :href="item.description || '#'"
            target="_blank"
            rel="noopener noreferrer"
            :title="item.description || undefined"
            class="text-zinc-600 dark:text-zinc-300 hover:text-primary-500"
          />
        </div>
        <p v-if="browseEvents.length > 5" class="text-[10px] text-zinc-500 dark:text-zinc-400 pt-1 text-right">
          외 {{ browseEvents.length - 5 }}개 페이지 더보기는 타임라인 참조
        </p>
      </div>
    </section>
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

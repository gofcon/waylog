<template>
  <div class="divide-y divide-default">
    <!-- 지출 요약 -->
    <section class="pb-4 space-y-2">
      <GBlockSectionHeader
        as="h3"
        :title="$t('diary.summary.expenseTitle')"
        icon="i-lucide-receipt"
        icon-class="text-warning-500"
        :ui="{ root: 'flex-nowrap gap-2', title: 'text-sm font-bold', actions: 'shrink-0' }"
      >
        <template #actions>
          <span class="text-sm font-extrabold text-warning-700 dark:text-warning-300">
            {{ $t('diary.summary.amountUnit', { amount: f.number(totalExpense) }) }}
          </span>
        </template>
      </GBlockSectionHeader>

      <div v-if="expenses.length === 0" class="text-xs text-muted py-2 text-center">
        {{ $t('diary.summary.expenseEmpty') }}
      </div>

      <div v-else class="divide-y divide-muted">
        <div
          v-for="(item, idx) in expenses"
          :key="idx"
          class="flex items-center justify-between text-xs py-1.5"
        >
          <div class="flex items-center gap-2 truncate">
            <span class="text-[10px] font-mono text-muted">
              {{ item.timestamp.includes('T') ? item.timestamp.split('T')[1].substring(0, 5) : '' }}
            </span>
            <span class="font-medium text-default truncate">
              {{ item.title }}
            </span>
          </div>
          <span class="font-semibold text-highlighted ml-2 shrink-0">
            {{ $t('diary.summary.amountUnit', { amount: f.number(item.amount ?? 0) }) }}
          </span>
        </div>
      </div>
    </section>

    <!-- 웹 브라우징 / 활동 요약 -->
    <section class="pt-4 space-y-2">
      <GBlockSectionHeader
        as="h3"
        :title="$t('diary.summary.browseTitle')"
        icon="i-lucide-globe"
        icon-class="text-gof-600 dark:text-gof-300"
        :ui="{ root: 'flex-nowrap gap-2', title: 'text-sm font-bold', actions: 'shrink-0' }"
      >
        <template #actions>
          <span class="text-xs text-muted">
            {{ $t('diary.summary.pageCount', { count: browseEvents.length }) }}
          </span>
        </template>
      </GBlockSectionHeader>

      <div v-if="browseEvents.length === 0" class="text-xs text-muted py-2 text-center">
        {{ $t('diary.summary.browseEmpty') }}
      </div>

      <div v-else class="space-y-1.5">
        <div
          v-for="(item, idx) in browseEvents.slice(0, 5)"
          :key="idx"
          class="flex items-center justify-between text-xs py-0.5 truncate"
        >
          <GIconText
            as="a"
            icon="i-lucide-external-link"
            icon-class="size-2.5 text-muted"
            :label="item.title"
            :href="item.description || '#'"
            target="_blank"
            rel="noopener noreferrer"
            :title="item.description || undefined"
            class="text-toned hover:text-primary-500"
          />
        </div>
        <p v-if="browseEvents.length > 5" class="text-[10px] text-muted pt-1 text-right">
          {{ $t('diary.summary.morePages', { count: browseEvents.length - 5 }) }}
        </p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { hasAmount } from '#shared/utils/eventSources'
import type { TimelineEvent } from '#shared/types/domain'

const props = defineProps<{
  events: TimelineEvent[]
}>()

const f = useFormat()

const expenses = computed(() => {
  return props.events.filter((e): e is TimelineEvent & { amount: number } => hasAmount(e))
})

const totalExpense = computed(() => {
  return expenses.value.reduce((acc, curr) => acc + curr.amount, 0)
})

const browseEvents = computed(() => {
  return props.events.filter(e => e.category === 'browse' || e.source === 'chrome')
})
</script>

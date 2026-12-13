<template>
  <!-- 빈 목록 안내 -->
  <div v-if="items.length === 0" class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-12 text-center text-zinc-500 dark:text-zinc-400">
    <UIcon name="i-lucide-globe" class="text-3xl mb-2 text-zinc-300 dark:text-zinc-600" />
    <p class="font-medium text-sm">해당 조건의 웹 브라우징 기록이 없습니다.</p>
    <p class="text-xs text-zinc-500 mt-1">크롬 동기화를 진행하거나 다른 날짜 필터를 확인해보세요.</p>
  </div>

  <!-- 웹 탐색 항목 카드 목록 -->
  <div v-else class="space-y-3">
    <div
      v-for="item in items"
      :key="item.id"
      :class="[
        'bg-white dark:bg-zinc-900 border rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3 transition-all',
        selectedIds.includes(item.id)
          ? 'border-primary-500 bg-primary-50/10 dark:bg-primary-950/10 ring-1 ring-primary-500'
          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
      ]"
    >
      <div class="flex items-start gap-3 flex-1 min-w-0">
        <input
          type="checkbox"
          :checked="selectedIds.includes(item.id)"
          @change="toggleSelection(item.id)"
          class="w-4 h-4 mt-1 rounded text-primary-600 focus:ring-primary-500 shrink-0 cursor-pointer"
        />

        <div class="w-8 h-8 rounded-xl bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 flex items-center justify-center shrink-0 text-sm mt-0.5">
          <UIcon name="i-lucide-globe" />
        </div>

        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-mono font-bold text-zinc-500 dark:text-zinc-400">
              {{ formatTime(item.timestamp) }}
            </span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
              {{ item.journal_date }}
            </span>

            <span
              v-if="item.isIncludedInJournal"
              class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary-50 dark:bg-primary-950/70 text-primary-700 dark:text-primary-400 border border-primary-200 dark:border-primary-800"
            >
              <UIcon name="i-lucide-check-circle-2" class="text-xs" /> 일기 반영됨
            </span>
            <span
              v-else
              class="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border border-zinc-200 dark:border-zinc-700"
            >
              미반영
            </span>
          </div>

          <div class="mt-1">
            <p class="font-bold text-sm text-zinc-900 dark:text-zinc-100 truncate">
              {{ item.custom_title || item.title }}
            </p>
            <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
              (원본: {{ item.title }})
            </p>
          </div>

          <div v-if="item.description" class="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
            <a
              :href="item.description"
              target="_blank"
              rel="noopener noreferrer"
              class="hover:underline text-gof-600 dark:text-gof-300 truncate inline-flex items-center gap-1"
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
          @click="emit('apply', item)"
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
          @click="emit('unapply', item)"
          title="이 항목을 일기 및 타임라인에서 제외(반영 취소)"
        >
          반영 취소
        </UButton>

        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-pencil"
          @click.stop="emit('edit', item)"
          title="정보 수정"
        >
          수정
        </UButton>

        <UButton
          size="xs"
          color="error"
          variant="ghost"
          icon="i-lucide-trash-2"
          :loading="deletingItemId === item.id"
          @click.stop="emit('delete', item)"
          title="항목 삭제"
        />

        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-right"
          @click="emit('goToJournal', item.journal_date)"
          title="해당 날짜 일기 화면으로 이동"
        >
          일기 보기
        </UButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import type { RefinedTimelineEvent } from '#shared/types/domain';

const props = defineProps<{
  items: RefinedTimelineEvent[];
  selectedIds: string[];
  applyingItemId: string | null;
  unapplyingItemId: string | null;
  deletingItemId: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:selectedIds', ids: string[]): void;
  (e: 'apply', item: RefinedTimelineEvent): void;
  (e: 'unapply', item: RefinedTimelineEvent): void;
  (e: 'edit', item: RefinedTimelineEvent): void;
  (e: 'delete', item: RefinedTimelineEvent): void;
  (e: 'goToJournal', dateStr: string): void;
}>();

const toggleSelection = (id: string) => {
  const next = props.selectedIds.includes(id)
    ? props.selectedIds.filter(existing => existing !== id)
    : [...props.selectedIds, id];
  emit('update:selectedIds', next);
};

const formatTime = (ts: string) => {
  if (!ts) return '';
  return dayjs(ts).format('HH:mm');
};
</script>

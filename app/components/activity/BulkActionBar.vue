<template>
  <div
    :class="[
      'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm flex flex-wrap items-center justify-between',
      compact ? 'p-3 gap-2' : 'p-3 sm:p-4 gap-3'
    ]"
  >
    <div class="flex items-center gap-2 flex-wrap">
      <label class="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          :checked="isAllSelected"
          @change="emit('toggleSelectAll')"
          class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
        />
        <span>{{ compact ? `전체 (${totalCount}건)` : `전체 선택 (총 ${totalCount}건)` }}</span>
      </label>

      <UButton
        v-if="showLongStayButton"
        size="xs"
        color="primary"
        variant="subtle"
        icon="i-lucide-clock"
        :disabled="longStayCount === 0"
        @click="emit('selectLongStay')"
        :title="`머무르는 시간 15분 이상 미반영 방문지 ${longStayCount}건만 선택`"
      >
        15분+ 방문지 ({{ longStayCount }}건)
      </UButton>

      <span v-if="selectedCount > 0" :class="compact ? 'text-[11px]' : 'text-xs'" class="text-primary-600 dark:text-primary-400 font-bold">
        {{ compact ? `선택 ${selectedCount}개` : `${selectedCount}개 선택됨` }}
      </span>
    </div>

    <div class="flex items-center flex-wrap" :class="compact ? 'gap-1.5' : 'gap-2'">
      <UButton
        color="primary"
        icon="i-lucide-sparkles"
        :size="compact ? 'xs' : 'sm'"
        :disabled="selectedCount === 0"
        :loading="isApplying"
        @click="emit('applySelected')"
      >
        {{ compact ? '선택 반영' : `선택한 ${selectedCount}개 항목 일기 반영` }}
      </UButton>

      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-undo-2"
        :size="compact ? 'xs' : 'sm'"
        :disabled="selectedCount === 0"
        :loading="isUnapplying"
        @click="emit('unapplySelected')"
      >
        {{ compact ? '선택 취소' : '선택 항목 반영 취소' }}
      </UButton>

      <UButton
        color="error"
        variant="outline"
        icon="i-lucide-trash-2"
        :size="compact ? 'xs' : 'sm'"
        :disabled="selectedCount === 0"
        :loading="isDeleting"
        @click="emit('deleteSelected')"
      >
        선택 삭제
      </UButton>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  totalCount: number;
  selectedCount: number;
  isAllSelected: boolean;
  isApplying: boolean;
  isUnapplying: boolean;
  isDeleting: boolean;
  compact?: boolean;
  showLongStayButton?: boolean;
  longStayCount?: number;
}>();

const emit = defineEmits<{
  (e: 'toggleSelectAll'): void;
  (e: 'selectLongStay'): void;
  (e: 'applySelected'): void;
  (e: 'unapplySelected'): void;
  (e: 'deleteSelected'): void;
}>();
</script>

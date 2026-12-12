<template>
  <UContextMenu :items="contextMenuItems">
    <div
      :class="[
        'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm flex flex-wrap items-center justify-between',
        compact ? 'p-2.5 gap-2' : 'p-3 sm:p-4 gap-3'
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
          v-if="showUnreflectedToggle"
          size="xs"
          class="h-7"
          :color="onlyUnreflected ? 'primary' : 'neutral'"
          :variant="onlyUnreflected ? 'solid' : 'outline'"
          icon="i-lucide-filter"
          @click="emit('toggleUnreflected')"
          title="일기에 아직 반영하지 않은 항목만 보기"
        >
          미반영
        </UButton>

        <UButton
          v-if="showLongStayButton && (longStayCount ?? 0) > 0"
          size="xs"
          class="h-7"
          color="primary"
          variant="subtle"
          icon="i-lucide-clock"
          @click="emit('selectLongStay')"
          :title="`머무르는 시간 15분 이상 미반영 방문지 ${longStayCount}건만 선택`"
        >
          15분+ 방문지 ({{ longStayCount }}건)
        </UButton>
      </div>

      <div class="flex items-center gap-1.5">
        <UButton
          color="primary"
          icon="i-lucide-sparkles"
          :size="compact ? 'xs' : 'sm'"
          :class="compact ? 'h-7' : 'h-8'"
          :disabled="selectedCount === 0"
          :loading="isApplying"
          @click="emit('applySelected')"
        >
          {{ compact ? '선택 반영' : `선택한 ${selectedCount}개 항목 일기 반영` }}
        </UButton>

        <UDropdownMenu :items="contextMenuItems">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-ellipsis-vertical"
            :size="compact ? 'xs' : 'sm'"
            :class="compact ? 'h-7 w-7 justify-center' : 'h-8 w-8 justify-center'"
            square
            :disabled="selectedCount === 0"
            :loading="isUnapplying || isDeleting"
            aria-label="선택 항목 작업 메뉴"
            title="선택 항목 반영 취소 · 삭제 (목록 우클릭으로도 가능)"
          />
        </UDropdownMenu>
      </div>
    </div>
  </UContextMenu>
</template>

<script setup lang="ts">
import type { ContextMenuItem, DropdownMenuItem } from '@nuxt/ui';

const props = defineProps<{
  totalCount: number;
  selectedCount: number;
  isAllSelected: boolean;
  isApplying: boolean;
  isUnapplying: boolean;
  isDeleting: boolean;
  compact?: boolean;
  showLongStayButton?: boolean;
  longStayCount?: number;
  showUnreflectedToggle?: boolean;
  onlyUnreflected?: boolean;
}>();

const emit = defineEmits<{
  (e: 'toggleSelectAll'): void;
  (e: 'toggleUnreflected'): void;
  (e: 'selectLongStay'): void;
  (e: 'applySelected'): void;
  (e: 'unapplySelected'): void;
  (e: 'deleteSelected'): void;
}>();

const contextMenuItems = computed<(ContextMenuItem & DropdownMenuItem)[][]>(() => [
  [
    {
      label: `선택 반영 (${props.selectedCount}개)`,
      icon: 'i-lucide-sparkles',
      disabled: props.selectedCount === 0 || props.isApplying,
      onSelect: () => emit('applySelected')
    },
    {
      label: '선택 항목 반영 취소',
      icon: 'i-lucide-undo-2',
      disabled: props.selectedCount === 0 || props.isUnapplying,
      onSelect: () => emit('unapplySelected')
    }
  ],
  [
    {
      label: '선택 항목 삭제',
      icon: 'i-lucide-trash-2',
      color: 'error',
      disabled: props.selectedCount === 0 || props.isDeleting,
      onSelect: () => emit('deleteSelected')
    }
  ]
]);
</script>

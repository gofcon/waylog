<template>
  <UContextMenu :items="contextMenuItems">
    <div
      :class="[
        'border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between',
        compact ? 'pb-2 gap-1.5' : 'pb-3 gap-3',
      ]"
    >
      <div class="flex items-center gap-2 flex-wrap min-w-0">
        <label
          class="flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer shrink-0"
        >
          <input
            type="checkbox"
            :checked="isAllSelected"
            @change="emit('toggleSelectAll')"
            class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
          />
          <span>{{
            compact
              ? `전체 (${totalCount}건)`
              : `전체 선택 (총 ${totalCount}건)`
          }}</span>
        </label>

        <select
          v-if="(familyMembers || []).length > 0"
          :value="selectedUserId"
          :class="[
            'bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-md px-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer',
            compact ? 'h-7 max-w-[120px]' : 'h-8 max-w-[150px]',
          ]"
          aria-label="구성원 필터"
          @change="
            emit(
              'update:selectedUserId',
              ($event.target as HTMLSelectElement).value,
            )
          "
        >
          <option value="all">전체 구성원</option>
          <option
            v-for="member in familyMembers || []"
            :key="member.id"
            :value="member.id"
          >
            {{ member.name || member.email?.split("@")[0] }}
          </option>
          <option value="unassigned">미지정 기기</option>
        </select>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <UButton
          color="primary"
          icon="i-lucide-sparkles"
          :size="compact ? 'xs' : 'sm'"
          :class="compact ? 'h-7' : 'h-8'"
          :disabled="selectedCount === 0"
          :loading="isApplying"
          @click="emit('applySelected')"
        >
          {{
            compact ? "선택 반영" : `선택한 ${selectedCount}개 항목 일기 반영`
          }}
        </UButton>

        <UDropdownMenu :items="contextMenuItems">
          <UButton
            :color="onlyUnreflected ? 'primary' : 'neutral'"
            :variant="onlyUnreflected ? 'soft' : 'outline'"
            icon="i-lucide-ellipsis-vertical"
            :size="compact ? 'xs' : 'sm'"
            :class="
              compact ? 'h-7 w-7 justify-center' : 'h-8 w-8 justify-center'
            "
            square
            :loading="isUnapplying || isDeleting"
            aria-label="필터 · 정렬 · 선택 작업 메뉴"
            :title="
              onlyUnreflected
                ? '미반영 필터 적용 중 · 필터/정렬/작업 메뉴'
                : '필터 · 정렬 · 선택 작업 메뉴'
            "
          />
        </UDropdownMenu>
      </div>
    </div>
  </UContextMenu>
</template>

<script setup lang="ts">
import type { ContextMenuItem, DropdownMenuItem } from "@nuxt/ui";
import type { FamilyMember } from "#shared/types/domain";

const props = defineProps<{
  totalCount: number;
  selectedCount: number;
  isAllSelected: boolean;
  isApplying: boolean;
  isUnapplying: boolean;
  isDeleting: boolean;
  onlyUnreflected: boolean;
  sortOrder: "asc" | "desc";
  familyMembers?: FamilyMember[];
  selectedUserId?: string;
  compact?: boolean;
  showLongStayButton?: boolean;
  longStayCount?: number;
}>();

const emit = defineEmits<{
  (e: "toggleSelectAll"): void;
  (e: "toggleUnreflected"): void;
  (e: "selectLongStay"): void;
  (e: "applySelected"): void;
  (e: "unapplySelected"): void;
  (e: "deleteSelected"): void;
  (e: "setSortOrder", order: "asc" | "desc"): void;
  (e: "update:selectedUserId", userId: string): void;
}>();

const contextMenuItems = computed<(ContextMenuItem & DropdownMenuItem)[][]>(
  () => [
    [
      {
        label: `선택 반영 (${props.selectedCount}개)`,
        icon: "i-lucide-sparkles",
        disabled: props.selectedCount === 0 || props.isApplying,
        onSelect: () => emit("applySelected"),
      },
      {
        label: "선택 항목 반영 취소",
        icon: "i-lucide-undo-2",
        disabled: props.selectedCount === 0 || props.isUnapplying,
        onSelect: () => emit("unapplySelected"),
      },
      {
        label: "선택 항목 삭제",
        icon: "i-lucide-trash-2",
        color: "error",
        disabled: props.selectedCount === 0 || props.isDeleting,
        onSelect: () => emit("deleteSelected"),
      },
    ],
    [
      {
        label: "미반영 항목만 보기",
        icon: props.onlyUnreflected ? "i-lucide-check" : "i-lucide-filter",
        color: props.onlyUnreflected ? "primary" : undefined,
        onSelect: () => emit("toggleUnreflected"),
      },
    ],
    [
      {
        label: "시간순 (오름차순)",
        icon:
          props.sortOrder === "asc"
            ? "i-lucide-check"
            : "i-lucide-arrow-up-narrow-wide",
        color: props.sortOrder === "asc" ? "primary" : undefined,
        onSelect: () => emit("setSortOrder", "asc"),
      },
      {
        label: "최신순 (내림차순)",
        icon:
          props.sortOrder === "desc"
            ? "i-lucide-check"
            : "i-lucide-arrow-down-wide-narrow",
        color: props.sortOrder === "desc" ? "primary" : undefined,
        onSelect: () => emit("setSortOrder", "desc"),
      },
    ],
  ],
);
</script>

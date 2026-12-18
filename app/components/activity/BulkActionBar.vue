<template>
  <UContextMenu :items="contextMenuItems">
    <div
      :class="[
        'border-b border-default flex flex-wrap items-center justify-between',
        compact ? 'pb-2 gap-1.5' : 'pb-3 gap-3'
      ]"
    >
      <div class="flex items-center gap-2 flex-wrap min-w-0">
        <UCheckbox
          :model-value="isAllSelected"
          :label="compact ? $t('activity.bulk.selectAllCompact', { count: totalCount }) : $t('activity.bulk.selectAllFull', { count: totalCount })"
          :ui="{ label: 'text-xs font-semibold text-toned cursor-pointer' }"
          class="shrink-0"
          @update:model-value="emit('toggleSelectAll')"
        />

        <USelect
          v-if="(familyMembers || []).length > 0"
          :model-value="selectedUserId || 'all'"
          :items="memberSelectItems"
          :size="compact ? 'xs' : 'sm'"
          :class="compact ? 'h-7 max-w-[120px]' : 'h-8 max-w-[150px]'"
          :ui="{ content: 'min-w-(--reka-select-trigger-width) w-auto' }"
          :aria-label="$t('activity.bulk.memberFilterAria')"
          @update:model-value="val => emit('update:selectedUserId', String(val || 'all'))"
        />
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
            compact
              ? $t('activity.bulk.applyCompact')
              : $t('activity.bulk.applyFull', { count: selectedCount })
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
            :aria-label="$t('activity.bulk.menuAria')"
            :title="
              onlyUnreflected
                ? $t('activity.bulk.menuTooltipFiltered')
                : $t('activity.bulk.menuTooltip')
            "
          />
        </UDropdownMenu>
      </div>
    </div>
  </UContextMenu>
</template>

<script setup lang="ts">
import type { ContextMenuItem, DropdownMenuItem } from '@nuxt/ui'
import type { FamilyMember } from '#shared/types/domain'

const { t } = useI18n()

const props = defineProps<{
  totalCount: number
  selectedCount: number
  isAllSelected: boolean
  isApplying: boolean
  isUnapplying: boolean
  isDeleting: boolean
  onlyUnreflected: boolean
  sortOrder: 'asc' | 'desc'
  familyMembers?: FamilyMember[]
  selectedUserId?: string
  compact?: boolean
  showLongStayButton?: boolean
  longStayCount?: number
  /** 메시지·카드내역·메모를 방문 장소에 자동 연결하는 메뉴 표시 */
  showNodeLinkAction?: boolean
  isLinkingNodes?: boolean
}>()

const emit = defineEmits<{
  'toggleSelectAll': []
  'toggleUnreflected': []
  'selectLongStay': []
  'applySelected': []
  'unapplySelected': []
  'deleteSelected': []
  'setSortOrder': [order: 'asc' | 'desc']
  'update:selectedUserId': [userId: string]
  'linkNodes': []
}>()

const memberSelectItems = computed(() => [
  { label: t('activity.bulk.allMembers'), value: 'all' },
  ...(props.familyMembers || [])
    .filter(member => Boolean(member.id))
    .map(member => ({
      label: member.name || member.email?.split('@')[0] || member.id,
      value: member.id
    })),
  { label: t('activity.bulk.unassignedDevice'), value: 'unassigned' }
])

const contextMenuItems = computed<(ContextMenuItem & DropdownMenuItem)[][]>(
  () => [
    [
      {
        label: t('activity.bulk.menuApplySelected', { count: props.selectedCount }),
        icon: 'i-lucide-sparkles',
        disabled: props.selectedCount === 0 || props.isApplying,
        onSelect: () => emit('applySelected')
      },
      {
        label: t('activity.bulk.menuUnapplySelected'),
        icon: 'i-lucide-undo-2',
        disabled: props.selectedCount === 0 || props.isUnapplying,
        onSelect: () => emit('unapplySelected')
      },
      {
        label: t('activity.bulk.menuDeleteSelected'),
        icon: 'i-lucide-trash-2',
        color: 'error',
        disabled: props.selectedCount === 0 || props.isDeleting,
        onSelect: () => emit('deleteSelected')
      }
    ],
    [
      {
        label: t('activity.bulk.menuOnlyUnreflected'),
        icon: props.onlyUnreflected ? 'i-lucide-check' : 'i-lucide-filter',
        color: props.onlyUnreflected ? 'primary' : undefined,
        onSelect: () => emit('toggleUnreflected')
      },
      ...(props.showNodeLinkAction
        ? [{
            label: t('activity.bulk.menuLinkNodes'),
            icon: 'i-lucide-map-pin-plus',
            disabled: props.isLinkingNodes,
            onSelect: () => emit('linkNodes')
          }]
        : [])
    ],
    [
      {
        label: t('activity.bulk.menuSortAsc'),
        icon:
          props.sortOrder === 'asc'
            ? 'i-lucide-check'
            : 'i-lucide-arrow-up-narrow-wide',
        color: props.sortOrder === 'asc' ? 'primary' : undefined,
        onSelect: () => emit('setSortOrder', 'asc')
      },
      {
        label: t('activity.bulk.menuSortDesc'),
        icon:
          props.sortOrder === 'desc'
            ? 'i-lucide-check'
            : 'i-lucide-arrow-down-wide-narrow',
        color: props.sortOrder === 'desc' ? 'primary' : undefined,
        onSelect: () => emit('setSortOrder', 'desc')
      }
    ]
  ]
)
</script>

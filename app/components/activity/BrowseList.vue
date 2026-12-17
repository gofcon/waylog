<template>
  <!-- 빈 목록 안내 -->
  <div v-if="items.length === 0" class="py-12 text-center text-muted">
    <UIcon name="i-lucide-globe" class="text-3xl mb-2 text-dimmed" />
    <p class="font-medium text-sm">
      {{ $t('activity.browseList.emptyTitle') }}
    </p>
    <p class="text-xs text-muted mt-1">
      {{ $t('activity.browseList.emptyDesc') }}
    </p>
  </div>

  <!-- 웹 탐색 항목 플랫 목록 -->
  <div v-else class="divide-y divide-default">
    <div
      v-for="item in items"
      :key="item.id"
      :class="[
        'py-3 px-2.5 flex items-start justify-between gap-3 transition-colors rounded-lg',
        selectedIds.includes(item.id)
          ? 'bg-primary/10'
          : 'hover:bg-muted'
      ]"
    >
      <div class="flex items-start gap-3 flex-1 min-w-0">
        <UCheckbox
          :model-value="selectedIds.includes(item.id)"
          class="mt-0.5 shrink-0"
          @update:model-value="toggleSelection(item.id)"
          @click.stop
        />

        <div class="w-8 h-8 rounded-xl bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 flex items-center justify-center shrink-0 text-sm mt-0.5">
          <UIcon name="i-lucide-globe" />
        </div>

        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-mono font-bold text-muted">
              {{ formatTime(item.timestamp) }}
            </span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-elevated text-toned border border-default">
              {{ item.journal_date }}
            </span>

            <GIconText
              v-if="item.isIncludedInJournal"
              icon="i-lucide-check-circle-2"
              icon-class="size-3"
              :truncate="false"
              class="gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary-strong border border-primary/30"
            >
              {{ $t('activity.browseList.reflected') }}
            </GIconText>
            <span
              v-else
              class="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-elevated text-muted border border-default"
            >
              {{ $t('activity.browseList.unreflected') }}
            </span>
          </div>

          <div class="mt-1">
            <p class="font-bold text-sm text-highlighted truncate">
              {{ item.custom_title || item.title }}
            </p>
            <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-muted truncate">
              {{ $t('activity.browseList.originalTitle', { title: item.title }) }}
            </p>
          </div>

          <div v-if="item.description" class="text-xs text-muted mt-0.5 truncate">
            <GIconText
              as="a"
              :href="item.description"
              target="_blank"
              rel="noopener noreferrer"
              icon="i-lucide-external-link"
              icon-class="size-[10px]"
              class="hover:underline text-gof-600 dark:text-gof-300 gap-1 max-w-full"
            >
              {{ item.description }}
            </GIconText>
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
          :title="$t('activity.browseList.applyTooltip')"
          @click="emit('apply', item)"
        >
          {{ $t('activity.browseList.apply') }}
        </UButton>

        <UButton
          v-else
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-undo-2"
          :loading="unapplyingItemId === item.id"
          :title="$t('activity.browseList.unapplyTooltip')"
          @click="emit('unapply', item)"
        >
          {{ $t('activity.browseList.unapply') }}
        </UButton>

        <UButton
          v-if="item.can_modify !== false"
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-pencil"
          :title="$t('activity.browseList.editTooltip')"
          @click.stop="emit('edit', item)"
        >
          {{ $t('activity.browseList.edit') }}
        </UButton>

        <UButton
          v-if="item.can_modify !== false"
          size="xs"
          color="error"
          variant="ghost"
          icon="i-lucide-trash-2"
          :loading="deletingItemId === item.id"
          :title="$t('activity.browseList.deleteTooltip')"
          @click.stop="emit('delete', item)"
        />
        <UBadge
          v-else
          color="neutral"
          variant="subtle"
          size="sm"
          icon="i-lucide-lock"
          :label="$t('activity.readonly.badge')"
          :title="$t('activity.readonly.tooltip')"
        />

        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-right"
          :title="$t('activity.browseList.goToJournalTooltip')"
          @click="emit('goToJournal', item.journal_date)"
        >
          {{ $t('activity.browseList.viewJournal') }}
        </UButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { RefinedTimelineEvent } from '#shared/types/domain'

const props = defineProps<{
  items: RefinedTimelineEvent[]
  selectedIds: string[]
  applyingItemId: string | null
  unapplyingItemId: string | null
  deletingItemId: string | null
}>()

const emit = defineEmits<{
  'update:selectedIds': [ids: string[]]
  'apply': [item: RefinedTimelineEvent]
  'unapply': [item: RefinedTimelineEvent]
  'edit': [item: RefinedTimelineEvent]
  'delete': [item: RefinedTimelineEvent]
  'goToJournal': [dateStr: string]
}>()

const toggleSelection = (id: string) => {
  const next = props.selectedIds.includes(id)
    ? props.selectedIds.filter(existing => existing !== id)
    : [...props.selectedIds, id]
  emit('update:selectedIds', next)
}

const formatTime = (ts: string) => {
  if (!ts) return ''
  return dayjs(ts).format('HH:mm')
}
</script>

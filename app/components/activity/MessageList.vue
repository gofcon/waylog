<template>
  <!-- 빈 목록 안내 -->
  <div v-if="items.length === 0" class="py-12 text-center text-muted">
    <UIcon name="i-lucide-message-circle" class="text-3xl mb-2 text-dimmed" />
    <p class="font-medium text-sm">
      {{ $t('activity.messageList.emptyTitle') }}
    </p>
    <p class="text-xs text-muted mt-1">
      {{ $t('activity.messageList.emptyDesc') }}
    </p>
  </div>

  <!-- 메시지 / 지출 플랫 목록 -->
  <div v-else class="divide-y divide-default">
    <div
      v-for="item in items"
      :key="item.id"
      :class="[
        'flex flex-col justify-between transition-colors cursor-pointer rounded-lg',
        compact ? 'py-2.5 px-2 gap-2' : 'py-3.5 px-2.5 lg:flex-row lg:items-start gap-3',
        focusedItemId === item.id
          ? 'bg-primary/10 ring-1 ring-inset ring-primary/40'
          : selectedIds.includes(item.id)
            ? 'bg-primary/10'
            : 'hover:bg-muted'
      ]"
      @click="emit('focus', item)"
    >
      <div class="flex items-start gap-2.5 flex-1 min-w-0">
        <div class="mt-0.5 shrink-0" @click.stop>
          <UCheckbox
            :model-value="selectedIds.includes(item.id)"
            @update:model-value="toggleSelection(item.id)"
          />
        </div>

        <div
          :class="[
            'w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-sm mt-0.5',
            getSourceIconClass(item)
          ]"
        >
          <UIcon :name="getSourceIcon(item)" />
        </div>

        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-xs font-mono font-bold text-muted">
              {{ formatTime(item.timestamp) }}
            </span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-elevated text-toned border border-default">
              {{ item.journal_date }}
            </span>

            <GBadge
              :value="getMessageSourceBadgeKey(item)"
              :map="messageSourceBadges"
              size="xs"
            />

            <span
              v-if="item.amount"
              class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-warning-50 dark:bg-warning-950/60 text-warning-700 dark:text-warning-300 border border-warning-200 dark:border-warning-800 font-mono"
            >
              {{ $t('activity.messageList.currencyAmount', { amount: f.number(Number(item.amount)) }) }}
            </span>

            <GIconText
              v-if="item.user_name || getWhatsAppSender(item)"
              icon="i-lucide-user"
              icon-class="size-[10px]"
              :truncate="false"
              class="text-[10px] font-bold px-1.5 py-0.5 rounded text-white gap-1 shadow-xs"
              :style="{ backgroundColor: item.device_color || '#0d9488' }"
            >
              {{ item.user_name || getWhatsAppSender(item) }}
            </GIconText>

            <GIconText
              v-if="item.isIncludedInJournal"
              icon="i-lucide-check-circle-2"
              icon-class="size-3"
              :truncate="false"
              class="gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary-strong border border-primary/30"
            >
              {{ $t('activity.messageList.reflected') }}
            </GIconText>
            <span
              v-else
              class="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-elevated text-muted border border-default"
            >
              {{ $t('activity.messageList.unreflected') }}
            </span>
          </div>

          <div class="mt-1.5">
            <p class="font-bold text-sm text-highlighted break-words">
              {{ item.custom_title || item.title }}
            </p>
            <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-muted truncate">
              {{ $t('activity.messageList.originalTitle', { title: item.title }) }}
            </p>
          </div>

          <p
            v-if="item.description && item.description !== (item.custom_title || item.title)"
            class="text-xs text-toned mt-1 whitespace-pre-line break-words"
          >
            {{ item.description }}
          </p>

          <!-- 첨부 사진 썸네일 -->
          <div
            v-if="item.photos && item.photos.length > 0"
            class="flex items-center gap-1.5 mt-2 overflow-x-auto pb-0.5"
          >
            <UButton
              v-for="(photo, pIdx) in item.photos.slice(0, 6)"
              :key="photo.id"
              color="neutral"
              variant="ghost"
              class="relative w-14 h-14 p-0 rounded-lg overflow-hidden border border-default hover:ring-2 hover:ring-primary-500 shrink-0 transition-all cursor-pointer"
              :title="photo.caption || photo.original_name"
              @click="emit('openPhoto', item, pIdx)"
            >
              <NuxtImg
                provider="none"
                :src="photo.url"
                :alt="photo.original_name"
                class="w-full h-full object-cover"
                loading="lazy"
              />
              <span
                v-if="pIdx === 5 && item.photos.length > 6"
                class="absolute inset-0 bg-black/60 text-white text-[10px] font-bold flex items-center justify-center"
              >
                +{{ item.photos.length - 5 }}
              </span>
            </UButton>
          </div>
        </div>
      </div>

      <!-- 액션 버튼들 -->
      <div
        :class="[
          'flex items-center gap-1 shrink-0',
          compact ? 'justify-end pt-1.5 border-t border-muted' : 'self-end lg:self-start gap-1.5'
        ]"
      >
        <UButton
          v-if="!item.isIncludedInJournal"
          size="xs"
          color="primary"
          variant="subtle"
          icon="i-lucide-plus"
          :loading="applyingItemId === item.id"
          :title="$t('activity.messageList.applyTooltip')"
          @click.stop="emit('apply', item)"
        >
          {{ compact ? $t('activity.messageList.applyShort') : $t('activity.messageList.apply') }}
        </UButton>

        <UButton
          v-else
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-undo-2"
          :loading="unapplyingItemId === item.id"
          :title="$t('activity.messageList.unapplyTooltip')"
          @click.stop="emit('unapply', item)"
        >
          {{ compact ? $t('activity.messageList.unapplyShort') : $t('activity.messageList.unapply') }}
        </UButton>

        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-camera"
          :loading="uploadingPhotoItemId === item.id"
          :title="$t('activity.messageList.attachPhotoTooltip')"
          @click.stop="emit('attachPhoto', item)"
        />

        <UButton
          v-if="item.can_modify !== false"
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-pencil"
          :title="$t('activity.messageList.editTooltip')"
          @click.stop="emit('edit', item)"
        >
          <span v-if="!compact">{{ $t('activity.messageList.edit') }}</span>
        </UButton>

        <UButton
          v-if="item.can_modify !== false"
          size="xs"
          color="error"
          variant="ghost"
          icon="i-lucide-trash-2"
          :loading="deletingItemId === item.id"
          :title="$t('activity.messageList.deleteTooltip')"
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
          v-if="!compact"
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-right"
          :title="$t('activity.messageList.goToJournalTooltip')"
          @click.stop="emit('goToJournal', item.journal_date)"
        >
          {{ $t('activity.messageList.viewJournal') }}
        </UButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { RefinedTimelineEvent } from '#shared/types/domain'

const f = useFormat()

const props = defineProps<{
  items: RefinedTimelineEvent[]
  selectedIds: string[]
  focusedItemId?: string | null
  compact?: boolean
  applyingItemId: string | null
  unapplyingItemId: string | null
  deletingItemId: string | null
  uploadingPhotoItemId?: string | null
}>()

const emit = defineEmits<{
  'update:selectedIds': [ids: string[]]
  'focus': [item: RefinedTimelineEvent]
  'apply': [item: RefinedTimelineEvent]
  'unapply': [item: RefinedTimelineEvent]
  'edit': [item: RefinedTimelineEvent]
  'delete': [item: RefinedTimelineEvent]
  'attachPhoto': [item: RefinedTimelineEvent]
  'openPhoto': [item: RefinedTimelineEvent, photoIndex: number]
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

const getSourceIcon = (item: RefinedTimelineEvent) => {
  if (item.source === 'card' || item.amount) return 'i-lucide-credit-card'
  if (item.source === 'whatsapp') {
    if (item.category === 'media') return 'i-lucide-image'
    if (item.category === 'location') return 'i-lucide-map-pin'
    return 'i-lucide-message-circle'
  }
  if (item.source === 'telegram') {
    if (item.category === 'media') return 'i-lucide-image'
    if (item.category === 'location') return 'i-lucide-map-pin'
    return 'i-lucide-send'
  }
  return 'i-lucide-sticky-note'
}

const getSourceIconClass = (item: RefinedTimelineEvent) => {
  if (item.source === 'card' || item.amount) {
    return 'bg-warning-50 dark:bg-warning-950/60 text-warning-700 dark:text-warning-300'
  }
  if (item.source === 'whatsapp') {
    return 'bg-primary/10 text-primary-strong'
  }
  if (item.source === 'telegram') {
    return 'bg-info-50 dark:bg-info-950/60 text-info-700 dark:text-info-400'
  }
  return 'bg-elevated text-toned'
}

const getWhatsAppSender = (item: RefinedTimelineEvent): string => {
  if (!item.metadata_json) return ''
  try {
    const meta = JSON.parse(item.metadata_json)
    return typeof meta?.senderName === 'string' ? meta.senderName : ''
  } catch {
    return ''
  }
}
</script>

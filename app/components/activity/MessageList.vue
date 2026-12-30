<template>
  <!-- 빈 목록 안내 -->
  <UEmpty
    v-if="items.length === 0"
    variant="naked"
    :icon="emptyIcon || 'i-lucide-message-circle'"
    :title="emptyTitle || $t('activity.messageList.emptyTitle')"
    :description="emptyDescription || $t('activity.messageList.emptyDesc')"
  />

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

            <!-- 구성원이 둘 이상일 때 누구 기록인지 (개인 색) -->
            <ActivityOwnerBadge v-if="showOwner" :item="item" />

            <!-- 커스텀 저장소 서브폴더(pay/memo/others 외)는 폴더명 배지, 그 외는 출처 배지 -->
            <UBadge
              v-if="customFolderOf(item)"
              color="neutral"
              variant="subtle"
              size="xs"
              icon="i-lucide-folder"
              :label="customFolderOf(item)!"
            />
            <GBadge
              v-else-if="!['telegram', 'whatsapp'].includes(getMessageSourceBadgeKey(item))"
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
              v-if="item.node_title"
              icon="i-lucide-map-pin"
              icon-class="size-3"
              :truncate="false"
              class="gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-info/10 text-info border border-info/30"
              :title="item.node_link_source === 'manual' ? $t('activity.nodeLink.manualTooltip') : $t('activity.nodeLink.appTooltip')"
            >
              {{ item.node_title }}
            </GIconText>

            <GBadge
              :value="item.isIncludedInJournal ? 'reflected' : 'unreflected'"
              :map="journalReflectBadges"
              size="xs"
            />
          </div>

          <div class="mt-1.5">
            <p class="font-bold text-sm text-highlighted break-words">
              {{ item.custom_title || item.title }}
            </p>
            <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-muted truncate">
              {{ $t('activity.messageList.originalTitle', { title: item.title }) }}
            </p>
          </div>

          <!-- 앱과 같이 내용 전체를 줄바꿈 그대로. 세 줄이 넘으면 눌러서 펼침 -->
          <p
            v-if="previewOf(item) && previewOf(item) !== (item.custom_title || item.title)"
            :class="['text-xs text-toned mt-1 whitespace-pre-line break-words', focusedItemId === item.id ? '' : 'line-clamp-3']"
          >
            {{ previewOf(item) }}
          </p>

          <!-- 첨부 일반 파일 (메모 서브폴더 files/ 등, 본인 개인 저장소에서 바로 열기) -->
          <div
            v-if="item.can_modify !== false && attachmentsOf(item).length > 0"
            class="flex items-center gap-1.5 flex-wrap mt-2"
            @click.stop
          >
            <UButton
              v-for="att in attachmentsOf(item)"
              :key="att.key"
              :to="`/api/user/storage/file?key=${encodeURIComponent(att.key)}`"
              target="_blank"
              external
              size="xs"
              color="neutral"
              variant="subtle"
              icon="i-lucide-paperclip"
              class="max-w-full"
            >
              <span class="truncate max-w-48">{{ att.name }}</span>
              <span v-if="att.size > 0" class="text-[10px] text-muted shrink-0">{{ f.bytes(att.size) }}</span>
            </UButton>
          </div>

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
          v-if="canUploadPhotos"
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
import { isAppMessageSource } from '#shared/utils/eventSources'
import { aiPreviewText } from '#shared/utils/aiConversation'
import { detectAiService } from '#shared/utils/aiService'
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
  /** 기록 주인 배지 표시 (구성원 둘 이상) */
  showOwner?: boolean
  /** 빈 목록 안내 (다른 화면에서 쓸 때) */
  emptyIcon?: string
  emptyTitle?: string
  emptyDescription?: string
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

const getSourceIcon = (item: RefinedTimelineEvent) => getMessageSourceIcon(item)

const customFolderOf = (item: RefinedTimelineEvent): string | null => {
  if (!isAppMessageSource(item.source)) return null
  const key = getMessageFolderKey(item)
  return key === 'memo' || key === 'others' || key === 'pay' ? null : key
}

// AI 대화는 주소 · [Q]/[A] 표시 대신 첫 질문을 미리보기로
const previewOf = (item: RefinedTimelineEvent) => (detectAiService(item) ? aiPreviewText(item.description) : (item.description || ''))

interface MessageFileAttachment {
  key: string
  name: string
  size: number
}

const attachmentsOf = (item: RefinedTimelineEvent): MessageFileAttachment[] => {
  if (!item.metadata_json) return []
  try {
    const parsed = JSON.parse(item.metadata_json) as { attachments?: unknown }
    if (!Array.isArray(parsed?.attachments)) return []
    return parsed.attachments.flatMap((raw) => {
      if (!raw || typeof raw !== 'object') return []
      const att = raw as { key?: unknown, name?: unknown, size?: unknown }
      if (typeof att.key !== 'string' || !att.key.trim()) return []
      const key = att.key.trim()
      const name = typeof att.name === 'string' && att.name.trim()
        ? att.name.trim()
        : (key.split('/').pop() || 'file')
      return [{ key, name, size: Number(att.size) || 0 }]
    })
  } catch {
    return []
  }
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
  if (isAppMessageSource(item.source) && item.category !== 'others') {
    return 'bg-secondary/10 text-secondary'
  }
  return 'bg-elevated text-toned'
}

// 저장소에 쓸 수 없으면(미등록 · 읽기 전용 키) 첨부 버튼을 숨김
const { canUpload: canUploadPhotos } = useUserStorage()
</script>

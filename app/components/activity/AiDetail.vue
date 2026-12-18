<template>
  <!-- 활동 > AI 오른쪽: 고른 기록의 질문 · 답변 -->
  <div
    class="h-full flex flex-col overflow-hidden"
    data-mobile-panel="wide"
  >
    <UEmpty
      v-if="!item"
      variant="naked"
      icon="i-lucide-message-square-text"
      :title="$t('activity.ai.detail.emptyTitle')"
      :description="$t('activity.ai.detail.emptyDesc')"
      class="my-auto"
    />

    <template v-else>
      <!-- 머리: 서비스 · 가져온 곳 · 시각 · 반영 상태 + 동작 -->
      <header class="shrink-0 p-3 lg:px-5 border-b border-default space-y-2.5">
        <div class="flex items-center gap-1.5 flex-wrap">
          <GBadge :value="getMessageSourceBadgeKey(item)" :map="messageSourceBadges" size="sm" />
          <GBadge :value="origin" :map="aiOriginBadges" size="sm" />
          <ActivityOwnerBadge v-if="showOwner" :item="item" />
          <GBadge
            :value="item.isIncludedInJournal ? 'reflected' : 'unreflected'"
            :map="journalReflectBadges"
            size="sm"
          />
          <span class="ml-auto text-xs text-muted font-mono tabular-nums">
            {{ item.journal_date }} {{ formatTime(item.timestamp) }}
          </span>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap [&_button]:whitespace-nowrap">
          <UButton
            v-if="!item.isIncludedInJournal"
            size="xs"
            color="primary"
            variant="subtle"
            icon="i-lucide-plus"
            :loading="applying"
            @click="emit('apply', item)"
          >
            {{ $t('activity.messageList.apply') }}
          </UButton>
          <UButton
            v-else
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-undo-2"
            :loading="unapplying"
            @click="emit('unapply', item)"
          >
            {{ $t('activity.messageList.unapply') }}
          </UButton>
          <UButton
            v-if="item.can_modify !== false"
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-pencil"
            :title="$t('activity.ai.detail.editTooltip')"
            @click="emit('edit', item)"
          >
            {{ $t('activity.messageList.edit') }}
          </UButton>
          <UButton
            v-if="conversation.links[0]"
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-external-link"
            :to="conversation.links[0]"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ $t('activity.ai.detail.openOriginal') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-arrow-right"
            class="ml-auto"
            @click="emit('goToJournal', item.journal_date)"
          >
            {{ $t('activity.messageList.viewJournal') }}
          </UButton>
        </div>
      </header>

      <!-- 본문: 질문 · 답변 차례대로 -->
      <div class="flex-1 min-h-0 overflow-y-auto p-3 lg:p-5 space-y-4 custom-scrollbar">
        <!-- 웹 기록은 본문이 없고 제목이 곧 대화 제목 -->
        <template v-if="origin === 'web'">
          <section class="space-y-1.5">
            <GIconText
              as="h3"
              icon="i-lucide-globe"
              :label="$t('activity.ai.detail.conversationTitle')"
              class="text-xs font-bold text-muted"
            />
            <p class="text-sm font-semibold text-highlighted break-words">
              {{ item.custom_title || item.title }}
            </p>
          </section>
          <UAlert
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            :description="$t('activity.ai.detail.webOnlyNotice')"
          />
        </template>

        <template v-else>
          <UAlert
            v-if="!conversation.hasQuestion"
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            :description="$t('activity.ai.detail.noQuestionNotice')"
          />

          <section
            v-for="(turn, index) in conversation.turns"
            :key="index"
            :class="[
              'space-y-1.5',
              turn.role === 'question' ? 'p-3 rounded-lg bg-muted border border-default' : ''
            ]"
          >
            <GIconText
              as="h3"
              :icon="turn.role === 'question' ? 'i-lucide-circle-help' : serviceIcon"
              :label="turn.role === 'question' ? $t('activity.ai.detail.question') : $t('activity.ai.detail.answer')"
              :icon-class="turn.role === 'question' ? 'text-gof-600 dark:text-gof-300' : 'text-secondary'"
              class="text-xs font-bold text-muted"
            />
            <p
              v-if="turn.role === 'question'"
              class="text-sm font-semibold text-highlighted whitespace-pre-wrap break-words"
            >
              {{ turn.text }}
            </p>
            <MDC
              v-else
              :value="turn.text"
              tag="article"
              class="text-sm text-default break-words [&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2"
            />
          </section>

          <p v-if="conversation.turns.length === 0" class="text-sm text-muted">
            {{ $t('activity.ai.detail.emptyBody') }}
          </p>
        </template>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { RefinedTimelineEvent } from '#shared/types/domain'
import { parseAiConversation } from '#shared/utils/aiConversation'
import { detectAiOrigin } from '#shared/utils/aiService'

const props = defineProps<{
  item: RefinedTimelineEvent | null
  applying?: boolean
  unapplying?: boolean
  showOwner?: boolean
}>()

const emit = defineEmits<{
  apply: [item: RefinedTimelineEvent]
  unapply: [item: RefinedTimelineEvent]
  edit: [item: RefinedTimelineEvent]
  goToJournal: [dateStr: string]
}>()

const conversation = computed(() => parseAiConversation({
  title: props.item?.title,
  customTitle: props.item?.custom_title,
  description: props.item?.description
}))

const origin = computed(() => (props.item ? detectAiOrigin(props.item) : 'share'))
const serviceIcon = computed(() => (props.item ? getMessageSourceIcon(props.item) : 'i-lucide-sparkles'))

const formatTime = (ts: string) => (ts ? dayjs(ts).format('HH:mm') : '')
</script>

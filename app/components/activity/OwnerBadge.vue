<template>
  <!-- 기록 주인 배지: 개인 색 배경 · 데스크톱은 이름, 모바일은 첫 글자 아바타 (배지 줄이 넘치지 않게) -->
  <UTooltip v-if="name" :text="name">
    <span
      class="inline-flex shrink-0 items-center"
      :aria-label="$t('activity.ownerBadge.aria', { name })"
    >
      <UAvatar
        :alt="name"
        size="2xs"
        class="lg:hidden"
        :style="{ backgroundColor: color }"
        :ui="{ fallback: 'text-white font-bold' }"
      />
      <GIconText
        icon="i-lucide-user"
        icon-class="size-3"
        :label="name"
        class="hidden lg:inline-flex gap-1 max-w-36 text-[10px] font-bold px-1.5 py-0.5 rounded text-white shadow-xs"
        :style="{ backgroundColor: color }"
      />
    </span>
  </UTooltip>
</template>

<script setup lang="ts">
import type { RefinedTimelineEvent } from '#shared/types/domain'
import { DEFAULT_PERSONAL_COLOR } from '#shared/utils/personalColor'

const props = defineProps<{
  item: Pick<RefinedTimelineEvent, 'user_name' | 'device_color' | 'metadata_json'>
}>()

/** WhatsApp 단체방처럼 GLog 사용자가 없는 글은 보낸 사람 이름 */
function senderOf(metadataJson?: string | null): string {
  if (!metadataJson) return ''
  try {
    const meta = JSON.parse(metadataJson)
    return typeof meta?.senderName === 'string' ? meta.senderName : ''
  } catch {
    return ''
  }
}

const name = computed(() => (props.item.user_name || senderOf(props.item.metadata_json)).trim())
// 서버가 기록마다 붙여 보내는 주인의 개인 색 (shared/utils/personalColor.ts)
const color = computed(() => props.item.device_color || DEFAULT_PERSONAL_COLOR)
</script>

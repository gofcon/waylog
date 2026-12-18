<template>
  <!-- 빈 목록 안내 -->
  <div v-if="items.length === 0" class="py-10 text-center text-muted">
    <UIcon name="i-lucide-map-pin-off" class="text-3xl mb-2 text-dimmed" />
    <p class="font-medium text-sm">
      {{ $t('activity.timelineList.emptyTitle') }}
    </p>
    <p class="text-xs text-muted mt-1">
      {{ $t('activity.timelineList.emptyDesc') }}
    </p>
  </div>

  <!-- 사이드바 위치 스크롤 목록 (플랫 구분선 리스트) -->
  <div v-else class="flex-1 min-h-0 overflow-y-auto pr-1 divide-y divide-default/80 custom-scrollbar">
    <template v-for="item in items" :key="item.id">
      <!-- 이동 노드: 지도에는 표시하지 않고 목록에서 시간 · 소요시간만 보여줌 (일기 반영 대상 아님) -->
      <div
        v-if="item.is_activity"
        :id="`activity-card-${item.id}`"
        :class="[
          'py-1.5 px-2 cursor-pointer transition-colors flex items-center gap-2.5 rounded-lg text-xs',
          focusedItemId === item.id ? 'bg-primary/10 ring-1 ring-inset ring-primary/40' : 'hover:bg-default/70'
        ]"
        :title="routeIndexMap.get(item.id)?.desc"
        @click="emit('focus', item)"
      >
        <span class="w-4 shrink-0" />
        <span class="w-7 h-5 flex items-center justify-center shrink-0">
          <span
            class="w-4 h-4 rounded-sm rotate-45 flex items-center justify-center text-white"
            :style="{ backgroundColor: routeIndexMap.get(item.id)?.color || item.device_color || '#4f46e5' }"
          >
            <UIcon :name="routeIndexMap.get(item.id)?.icon || 'i-lucide-navigation'" class="-rotate-45 size-2.5" />
          </span>
        </span>
        <span class="font-mono font-bold text-muted">{{ formatTime(item.timestamp) }}</span>
        <span class="min-w-0 truncate text-toned">
          {{ routeIndexMap.get(item.id)?.badgeText || $t('activity.timelineList.moveDuration', { minutes: item.duration_minutes || 0 }) }}
        </span>
      </div>

      <div
        v-else
        :id="`activity-card-${item.id}`"
        :class="[
          'py-2.5 px-2 cursor-pointer transition-colors flex items-start gap-2.5 rounded-lg',
          focusedItemId === item.id
            ? 'bg-primary/10 ring-1 ring-inset ring-primary/40'
            : selectedIds.includes(item.id)
              ? 'bg-gof-50/60 dark:bg-gof-900/30'
              : 'hover:bg-default/70'
        ]"
        @click="emit('focus', item)"
      >
        <!-- 체크박스 -->
        <div class="mt-0.5 shrink-0" @click.stop>
          <UCheckbox
            :model-value="selectedIds.includes(item.id)"
            @update:model-value="toggleSelection(item.id)"
          />
        </div>

        <!-- 번호/이동 배지 (출발/도착: 사각형 번호 · 장소: 원형 번호 · 이동: 마름모 수단 아이콘, 색상: 개인 색상) -->
        <div
          v-if="routeIndexMap.has(item.id)"
          class="w-7 h-7 flex items-center justify-center shrink-0 mt-0.5"
          :title="[
            routeIndexMap.get(item.id)?.index != null ? `#${routeIndexMap.get(item.id)?.index} ${routeIndexMap.get(item.id)?.desc}` : routeIndexMap.get(item.id)?.desc,
            item.user_name || item.device_name
          ].filter(Boolean).join(' · ')"
        >
          <span
            :class="[
              'flex items-center justify-center text-xs font-bold text-white shadow-xs',
              routeIndexMap.get(item.id)?.shape === 'diamond'
                ? 'w-5.5 h-5.5 rounded-sm rotate-45 text-[11px]'
                : routeIndexMap.get(item.id)?.shape === 'square'
                  ? 'w-7 h-7 rounded-md'
                  : 'w-7 h-7 rounded-full'
            ]"
            :style="{ backgroundColor: routeIndexMap.get(item.id)?.color }"
          >
            <UIcon
              v-if="routeIndexMap.get(item.id)?.index == null"
              :name="routeIndexMap.get(item.id)?.icon || 'i-lucide-navigation'"
              :class="routeIndexMap.get(item.id)?.shape === 'diamond' ? '-rotate-45 size-3' : 'size-3.5'"
            />
            <span v-else :class="routeIndexMap.get(item.id)?.shape === 'diamond' ? '-rotate-45 leading-none' : 'leading-none'">
              {{ routeIndexMap.get(item.id)?.index }}
            </span>
          </span>
        </div>
        <div
          v-else
          class="w-7 h-7 rounded-xl bg-elevated text-muted flex items-center justify-center shrink-0 text-xs mt-0.5"
        >
          <UIcon :name="item.is_activity ? 'i-lucide-navigation' : 'i-lucide-map-pin'" />
        </div>

        <!-- 내용 본문 -->
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <GIconText
              v-if="routeIndexMap.has(item.id)"
              :icon="routeIndexMap.get(item.id)?.icon"
              icon-class="size-[11px]"
              :truncate="false"
              class="text-[10px] font-extrabold px-1.5 py-0.5 rounded border gap-1"
              :style="{
                color: routeIndexMap.get(item.id)?.color,
                borderColor: routeIndexMap.get(item.id)?.color + '40',
                backgroundColor: routeIndexMap.get(item.id)?.color + '15'
              }"
              :title="routeIndexMap.get(item.id)?.desc"
            >
              <!-- 번호는 왼쪽 원에 있으므로 출발·도착·체류시간만 -->
              {{ routeIndexMap.get(item.id)?.badgeText }}
            </GIconText>

            <span class="text-xs font-mono font-bold text-muted">
              {{ formatTime(item.timestamp) }}
            </span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-elevated text-toned border border-default">
              {{ item.journal_date }}
            </span>

            <GIconText
              v-if="item.isIncludedInJournal"
              icon="i-lucide-check-circle-2"
              icon-class="size-[11px]"
              :truncate="false"
              class="gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary/10 text-primary-strong border border-primary/30 ml-auto"
            >
              {{ $t('activity.timelineList.reflected') }}
            </GIconText>
            <span
              v-else
              class="inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-elevated text-muted border border-default ml-auto"
            >
              {{ $t('activity.timelineList.unreflected') }}
            </span>
          </div>

          <div class="mt-1">
            <p class="font-bold text-sm text-highlighted truncate">
              {{ item.custom_title || item.title }}
            </p>
            <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-muted truncate">
              {{ $t('activity.timelineList.originalTitle', { title: item.title }) }}
            </p>
          </div>

          <!-- 이 장소에 연결된 메시지 · 카드내역 · 메모 -->
          <ul v-if="item.linked_items && item.linked_items.length > 0" class="mt-1.5 space-y-0.5" @click.stop>
            <li
              v-for="linked in item.linked_items"
              :key="linked.id"
              class="flex items-center gap-1.5 text-[11px] min-w-0"
              :title="linked.node_link_source === 'manual' ? $t('activity.nodeLink.manualTooltip') : $t('activity.nodeLink.autoTooltip')"
            >
              <UIcon :name="linkedItemIcon(linked)" class="size-3 shrink-0 text-muted" />
              <span class="min-w-0 flex-1 truncate text-toned" :title="linked.title">{{ linked.title }}</span>
              <span v-if="linked.amount" class="ml-auto shrink-0 font-mono font-semibold text-warning">
                {{ $t('activity.messageList.currencyAmount', { amount: f.number(Number(linked.amount)) }) }}
              </span>
            </li>
          </ul>

          <!-- 첨부 사진 썸네일 스트립 -->
          <div v-if="item.photos && item.photos.length > 0" class="flex items-center gap-1.5 mt-2 overflow-x-auto pb-0.5" @click.stop>
            <UButton
              v-for="(photo, pIdx) in item.photos.slice(0, 6)"
              :key="photo.id"
              color="neutral"
              variant="ghost"
              class="relative w-12 h-12 p-0 rounded-lg overflow-hidden border border-default hover:ring-2 hover:ring-primary-500 shrink-0 transition-all cursor-pointer"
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

          <!-- 카드 하단 버튼들 -->
          <div class="flex items-center justify-between gap-1.5 mt-2.5 pt-2 border-t border-muted">
            <div class="flex items-center gap-1">
              <UButton
                v-if="!item.isIncludedInJournal"
                size="xs"
                color="primary"
                variant="subtle"
                icon="i-lucide-plus"
                :loading="applyingItemId === item.id"
                :title="$t('activity.timelineList.applyTooltip')"
                @click.stop="emit('apply', item)"
              >
                {{ $t('activity.timelineList.apply') }}
              </UButton>

              <UButton
                v-else
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-undo-2"
                :loading="unapplyingItemId === item.id"
                :title="$t('activity.timelineList.unapplyTooltip')"
                @click.stop="emit('unapply', item)"
              >
                {{ $t('activity.timelineList.unapply') }}
              </UButton>

              <UButton
                size="xs"
                color="neutral"
                variant="ghost"
                icon="i-lucide-camera"
                :loading="uploadingPhotoItemId === item.id"
                :title="$t('activity.timelineList.attachPhotoTooltip')"
                @click.stop="emit('attachPhoto', item)"
              />

              <UButton
                v-if="item.can_modify !== false"
                size="xs"
                color="neutral"
                variant="ghost"
                icon="i-lucide-pencil"
                :title="$t('activity.timelineList.editTooltip')"
                @click.stop="emit('edit', item)"
              >
                {{ $t('activity.timelineList.edit') }}
              </UButton>

              <UButton
                v-if="item.can_modify !== false"
                size="xs"
                color="error"
                variant="ghost"
                icon="i-lucide-trash-2"
                :loading="deletingItemId === item.id"
                :title="$t('activity.timelineList.deleteTooltip')"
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
            </div>

            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-calendar-days"
              :title="$t('activity.timelineList.goToJournalTooltip')"
              @click.stop="emit('goToJournal', item.journal_date)"
            >
              {{ $t('activity.timelineList.journal') }}
            </UButton>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { NodeLinkedItem, RefinedTimelineEvent, RouteNodeBadgeInfo } from '#shared/types/domain'

const props = defineProps<{
  items: RefinedTimelineEvent[]
  selectedIds: string[]
  focusedItemId: string | null
  routeIndexMap: Map<string, RouteNodeBadgeInfo>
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

const f = useFormat()

const linkedItemIcon = (linked: NodeLinkedItem) => getMessageSourceIcon(linked)

const formatTime = (ts: string) => {
  if (!ts) return ''
  return dayjs(ts).format('HH:mm')
}
</script>

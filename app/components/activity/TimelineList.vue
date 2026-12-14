<template>
  <!-- 빈 목록 안내 -->
  <div v-if="items.length === 0" class="py-10 text-center text-zinc-500 dark:text-zinc-400">
    <UIcon name="i-lucide-map-pin-off" class="text-3xl mb-2 text-zinc-300 dark:text-zinc-600" />
    <p class="font-medium text-sm">
      해당 조건의 위치 기록이 없습니다.
    </p>
    <p class="text-xs text-zinc-500 mt-1">
      날짜 필터를 변경하거나 설정을 확인해보세요.
    </p>
  </div>

  <!-- 사이드바 위치 스크롤 목록 (플랫 구분선 리스트) -->
  <div v-else class="flex-1 min-h-0 overflow-y-auto pr-1 divide-y divide-zinc-200/80 dark:divide-zinc-800 custom-scrollbar">
    <div
      v-for="item in items"
      :id="`activity-card-${item.id}`"
      :key="item.id"
      :class="[
        'py-2.5 px-2 cursor-pointer transition-colors flex items-start gap-2.5 rounded-lg',
        focusedItemId === item.id
          ? 'bg-primary-50/70 dark:bg-primary-950/40 ring-1 ring-inset ring-primary-500/40'
          : selectedIds.includes(item.id)
            ? 'bg-gof-50/60 dark:bg-gof-900/30'
            : 'hover:bg-white/70 dark:hover:bg-zinc-900/60'
      ]"
      @click="emit('focus', item)"
    >
      <!-- 체크박스 -->
      <input
        type="checkbox"
        :checked="selectedIds.includes(item.id)"
        class="w-4 h-4 mt-1 rounded text-primary-600 focus:ring-primary-500 shrink-0 cursor-pointer"
        @change="toggleSelection(item.id)"
        @click.stop
      >

      <!-- 번호 배지 또는 위치 아이콘 -->
      <div
        v-if="routeIndexMap.has(item.id)"
        class="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold text-white shadow-xs mt-0.5"
        :style="{ backgroundColor: routeIndexMap.get(item.id)?.color }"
        :title="`#${routeIndexMap.get(item.id)?.index} ${routeIndexMap.get(item.id)?.desc}`"
      >
        {{ routeIndexMap.get(item.id)?.index }}
      </div>
      <div
        v-else
        class="w-7 h-7 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-500 flex items-center justify-center shrink-0 text-xs mt-0.5"
      >
        <UIcon :name="item.is_activity ? 'i-lucide-navigation' : 'i-lucide-map-pin'" />
      </div>

      <!-- 내용 본문 -->
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span
            v-if="routeIndexMap.has(item.id)"
            class="text-[10px] font-extrabold px-1.5 py-0.5 rounded border inline-flex items-center gap-1"
            :style="{
              color: routeIndexMap.get(item.id)?.color,
              borderColor: routeIndexMap.get(item.id)?.color + '40',
              backgroundColor: routeIndexMap.get(item.id)?.color + '15'
            }"
            :title="routeIndexMap.get(item.id)?.desc"
          >
            <UIcon v-if="routeIndexMap.get(item.id)?.icon" :name="routeIndexMap.get(item.id)!.icon!" class="text-[11px]" />
            노드 #{{ routeIndexMap.get(item.id)?.index }} · {{ routeIndexMap.get(item.id)?.badgeText }}
          </span>

          <span class="text-xs font-mono font-bold text-zinc-500 dark:text-zinc-400">
            {{ formatTime(item.timestamp) }}
          </span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
            {{ item.journal_date }}
          </span>

          <span
            v-if="item.user_name || item.device_name"
            class="text-[10px] font-bold px-1.5 py-0.5 rounded text-white inline-flex items-center gap-1 shadow-xs"
            :style="{ backgroundColor: item.device_color || '#4f46e5' }"
          >
            <UIcon name="i-lucide-user" class="text-[10px]" />
            <span>{{ item.user_name || item.device_name }}</span>
            <span v-if="item.user_name && item.device_name && item.user_name !== item.device_name" class="opacity-85 font-normal text-[9px]">
              ({{ item.device_name }})
            </span>
          </span>

          <span
            v-if="item.isIncludedInJournal"
            class="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary-50 dark:bg-primary-950/70 text-primary-700 dark:text-primary-400 border border-primary-200 dark:border-primary-800 ml-auto"
          >
            <UIcon name="i-lucide-check-circle-2" class="text-[11px]" /> 반영됨
          </span>
          <span
            v-else
            class="inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700 ml-auto"
          >
            미반영
          </span>
        </div>

        <div class="mt-1">
          <p class="font-bold text-sm text-zinc-900 dark:text-zinc-100 truncate">
            {{ item.custom_title || item.title }}
          </p>
          <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
            (원본: {{ item.title }})
          </p>
        </div>

        <p v-if="item.description" class="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
          {{ item.description }}
        </p>

        <!-- 첨부 사진 썸네일 스트립 -->
        <div
          v-if="item.photos && item.photos.length > 0"
          class="flex items-center gap-1.5 mt-2 overflow-x-auto pb-0.5"
          @click.stop
        >
          <button
            v-for="(photo, pIdx) in item.photos.slice(0, 6)"
            :key="photo.id"
            type="button"
            class="relative w-12 h-12 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 hover:ring-2 hover:ring-primary-500 shrink-0 transition-all cursor-pointer"
            :title="photo.caption || photo.original_name"
            @click="emit('openPhoto', item, pIdx)"
          >
            <img
              :src="photo.url"
              :alt="photo.original_name"
              class="w-full h-full object-cover"
              loading="lazy"
            >
            <span
              v-if="pIdx === 5 && item.photos.length > 6"
              class="absolute inset-0 bg-zinc-950/60 text-white text-[10px] font-bold flex items-center justify-center"
            >
              +{{ item.photos.length - 5 }}
            </span>
          </button>
        </div>

        <!-- 카드 하단 버튼들 -->
        <div class="flex items-center justify-between gap-1.5 mt-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
          <div class="flex items-center gap-1">
            <UButton
              v-if="!item.isIncludedInJournal"
              size="xs"
              color="primary"
              variant="subtle"
              icon="i-lucide-plus"
              :loading="applyingItemId === item.id"
              title="이 장소를 일기에 반영"
              @click.stop="emit('apply', item)"
            >
              일기 반영
            </UButton>

            <UButton
              v-else
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-undo-2"
              :loading="unapplyingItemId === item.id"
              title="일기 및 타임라인에서 제외(반영 취소)"
              @click.stop="emit('unapply', item)"
            >
              반영 취소
            </UButton>

            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-camera"
              :loading="uploadingPhotoItemId === item.id"
              title="이 위치에 사진 직접 첨부"
              @click.stop="emit('attachPhoto', item)"
            />

            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-pencil"
              title="정보 수정 (표시명, 시간, 설명 등)"
              @click.stop="emit('edit', item)"
            >
              수정
            </UButton>

            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              :loading="deletingItemId === item.id"
              title="항목 삭제"
              @click.stop="emit('delete', item)"
            />
          </div>

          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-calendar-days"
            title="해당 날짜 일기 보기"
            @click.stop="emit('goToJournal', item.journal_date)"
          >
            일기
          </UButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { RefinedTimelineEvent, RouteNodeBadgeInfo } from '#shared/types/domain'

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

const formatTime = (ts: string) => {
  if (!ts) return ''
  return dayjs(ts).format('HH:mm')
}
</script>

<template>
  <!-- 빈 목록 안내 -->
  <div v-if="items.length === 0" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-slate-400">
    <UIcon name="i-lucide-map-pin-off" class="text-3xl mb-2 text-slate-300 dark:text-slate-600" />
    <p class="font-medium text-sm">해당 조건의 위치 기록이 없습니다.</p>
    <p class="text-xs text-slate-500 mt-1">날짜 필터를 변경하거나 설정을 확인해보세요.</p>
  </div>

  <!-- 사이드바 위치 카드 스크롤 목록 -->
  <div v-else class="max-h-[calc(100vh-270px)] min-h-[460px] overflow-y-auto pr-1 space-y-2.5 custom-scrollbar">
    <div
      v-for="item in items"
      :key="item.id"
      :id="`activity-card-${item.id}`"
      @click="emit('focus', item)"
      :class="[
        'bg-white dark:bg-slate-900 border rounded-2xl p-3.5 shadow-sm cursor-pointer transition-all flex items-start gap-3',
        focusedItemId === item.id
          ? 'border-primary-500 ring-2 ring-primary-500/20 bg-primary-50/10 dark:bg-primary-950/20'
          : selectedIds.includes(item.id)
          ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/10 dark:bg-indigo-950/10'
          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
      ]"
    >
      <!-- 체크박스 -->
      <input
        type="checkbox"
        :checked="selectedIds.includes(item.id)"
        @change="toggleSelection(item.id)"
        @click.stop
        class="w-4 h-4 mt-1 rounded text-primary-600 focus:ring-primary-500 shrink-0 cursor-pointer"
      />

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
        class="w-7 h-7 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0 text-xs mt-0.5"
      >
        <UIcon :name="item.is_activity ? 'i-lucide-navigation' : 'i-lucide-map-pin'" />
      </div>

      <!-- 내용 본문 -->
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span
            v-if="routeIndexMap.has(item.id)"
            class="text-[10px] font-extrabold px-1.5 py-0.2 rounded border inline-flex items-center gap-1"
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

          <span class="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
            {{ formatTime(item.timestamp) }}
          </span>
          <span class="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            {{ item.journal_date }}
          </span>

          <span
            v-if="item.user_name || item.device_name"
            class="text-[10px] font-bold px-1.5 py-0.2 rounded text-white inline-flex items-center gap-1 shadow-xs"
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
            class="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 ml-auto"
          >
            <UIcon name="i-lucide-check-circle-2" class="text-[11px]" /> 반영됨
          </span>
          <span
            v-else
            class="inline-flex items-center text-[10px] font-medium px-1.5 py-0.2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-200 dark:border-slate-700 ml-auto"
          >
            미반영
          </span>
        </div>

        <div class="mt-1">
          <p class="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
            {{ item.custom_title || item.title }}
          </p>
          <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-slate-400 truncate">
            (원본: {{ item.title }})
          </p>
        </div>

        <p v-if="item.description" class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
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
            @click="emit('openPhoto', item, pIdx)"
            class="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-teal-500 shrink-0 transition-all cursor-pointer"
            :title="photo.caption || photo.original_name"
          >
            <img :src="photo.url" :alt="photo.original_name" class="w-full h-full object-cover" loading="lazy" />
            <span
              v-if="pIdx === 5 && item.photos.length > 6"
              class="absolute inset-0 bg-slate-950/60 text-white text-[10px] font-bold flex items-center justify-center"
            >
              +{{ item.photos.length - 5 }}
            </span>
          </button>
        </div>

        <!-- 카드 하단 버튼들 -->
        <div class="flex items-center justify-between gap-1.5 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <div class="flex items-center gap-1">
            <UButton
              v-if="!item.isIncludedInJournal"
              size="xs"
              color="primary"
              variant="subtle"
              icon="i-lucide-plus"
              :loading="applyingItemId === item.id"
              @click.stop="emit('apply', item)"
              title="이 장소를 일기에 반영"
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
              @click.stop="emit('unapply', item)"
              title="일기 및 타임라인에서 제외(반영 취소)"
            >
              반영 취소
            </UButton>

            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-camera"
              :loading="uploadingPhotoItemId === item.id"
              @click.stop="emit('attachPhoto', item)"
              title="이 위치에 사진 직접 첨부"
            />

            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-pencil"
              @click.stop="emit('edit', item)"
              title="정보 수정 (표시명, 시간, 설명 등)"
            >
              수정
            </UButton>

            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              :loading="deletingItemId === item.id"
              @click.stop="emit('delete', item)"
              title="항목 삭제"
            />
          </div>

          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-calendar-days"
            @click.stop="emit('goToJournal', item.journal_date)"
            title="해당 날짜 일기 보기"
          >
            일기
          </UButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import type { RefinedTimelineEvent, RouteNodeBadgeInfo } from '#shared/types/domain';

const props = defineProps<{
  items: RefinedTimelineEvent[];
  selectedIds: string[];
  focusedItemId: string | null;
  routeIndexMap: Map<string, RouteNodeBadgeInfo>;
  applyingItemId: string | null;
  unapplyingItemId: string | null;
  deletingItemId: string | null;
  uploadingPhotoItemId?: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:selectedIds', ids: string[]): void;
  (e: 'focus', item: RefinedTimelineEvent): void;
  (e: 'apply', item: RefinedTimelineEvent): void;
  (e: 'unapply', item: RefinedTimelineEvent): void;
  (e: 'edit', item: RefinedTimelineEvent): void;
  (e: 'delete', item: RefinedTimelineEvent): void;
  (e: 'attachPhoto', item: RefinedTimelineEvent): void;
  (e: 'openPhoto', item: RefinedTimelineEvent, photoIndex: number): void;
  (e: 'goToJournal', dateStr: string): void;
}>();

const toggleSelection = (id: string) => {
  const next = props.selectedIds.includes(id)
    ? props.selectedIds.filter(existing => existing !== id)
    : [...props.selectedIds, id];
  emit('update:selectedIds', next);
};

const formatTime = (ts: string) => {
  if (!ts) return '';
  return dayjs(ts).format('HH:mm');
};
</script>

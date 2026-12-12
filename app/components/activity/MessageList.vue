<template>
  <!-- 빈 목록 안내 -->
  <div v-if="items.length === 0" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center text-slate-400">
    <UIcon name="i-lucide-message-circle" class="text-3xl mb-2 text-slate-300 dark:text-slate-600" />
    <p class="font-medium text-sm">해당 조건의 메시지·지출 기록이 없습니다.</p>
    <p class="text-xs text-slate-500 mt-1">WhatsApp 메시지, 카드/Pay 결제 내역, 수동 기록이 이곳에 먼저 모입니다.</p>
  </div>

  <!-- 메시지 / 지출 카드 목록 -->
  <div v-else :class="compact ? 'space-y-2' : 'space-y-3'">
    <div
      v-for="item in items"
      :key="item.id"
      @click="emit('focus', item)"
      :class="[
        'bg-white dark:bg-slate-900 border rounded-2xl shadow-sm flex flex-col justify-between transition-all cursor-pointer',
        compact ? 'p-3 gap-2' : 'p-4 sm:flex-row sm:items-start gap-3',
        focusedItemId === item.id
          ? 'border-primary-500 ring-2 ring-primary-500/30 bg-primary-50/20 dark:bg-primary-950/20'
          : selectedIds.includes(item.id)
            ? 'border-primary-500 bg-primary-50/10 dark:bg-primary-950/10 ring-1 ring-primary-500'
            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
      ]"
    >
      <div class="flex items-start gap-2.5 flex-1 min-w-0">
        <input
          type="checkbox"
          :checked="selectedIds.includes(item.id)"
          @click.stop
          @change="toggleSelection(item.id)"
          class="w-4 h-4 mt-1 rounded text-primary-600 focus:ring-primary-500 shrink-0 cursor-pointer"
        />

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
            <span class="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
              {{ formatTime(item.timestamp) }}
            </span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              {{ item.journal_date }}
            </span>

            <span
              :class="[
                'text-[10px] font-bold px-1.5 py-0.5 rounded border',
                getSourceBadgeClass(item)
              ]"
            >
              {{ getSourceLabel(item) }}
            </span>

            <span
              v-if="item.amount"
              class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-mono"
            >
              {{ Number(item.amount).toLocaleString() }}원
            </span>

            <span
              v-if="item.user_name || getWhatsAppSender(item)"
              class="text-[10px] font-bold px-1.5 py-0.5 rounded text-white inline-flex items-center gap-1 shadow-xs"
              :style="{ backgroundColor: item.device_color || '#0d9488' }"
            >
              <UIcon name="i-lucide-user" class="text-[10px]" />
              <span>{{ item.user_name || getWhatsAppSender(item) }}</span>
            </span>

            <span
              v-if="item.isIncludedInJournal"
              class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"
            >
              <UIcon name="i-lucide-check-circle-2" class="text-xs" /> 일기 반영됨
            </span>
            <span
              v-else
              class="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700"
            >
              미반영
            </span>
          </div>

          <div class="mt-1.5">
            <p class="font-bold text-sm text-slate-900 dark:text-slate-100 break-words">
              {{ item.custom_title || item.title }}
            </p>
            <p v-if="item.custom_title && item.custom_title !== item.title" class="text-[10px] text-slate-400 truncate">
              (원본: {{ item.title }})
            </p>
          </div>

          <p
            v-if="item.description && item.description !== (item.custom_title || item.title)"
            class="text-xs text-slate-600 dark:text-slate-400 mt-1 whitespace-pre-line break-words"
          >
            {{ item.description }}
          </p>

          <!-- 첨부 사진 썸네일 -->
          <div
            v-if="item.photos && item.photos.length > 0"
            class="flex items-center gap-1.5 mt-2 overflow-x-auto pb-0.5"
          >
            <button
              v-for="(photo, pIdx) in item.photos.slice(0, 6)"
              :key="photo.id"
              type="button"
              @click="emit('openPhoto', item, pIdx)"
              class="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-teal-500 shrink-0 transition-all cursor-pointer"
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
        </div>
      </div>

      <!-- 액션 버튼들 -->
      <div
        :class="[
          'flex items-center gap-1 shrink-0',
          compact ? 'justify-end pt-1.5 border-t border-slate-100 dark:border-slate-800/80' : 'self-end sm:self-start gap-1.5'
        ]"
      >
        <UButton
          v-if="!item.isIncludedInJournal"
          size="xs"
          color="primary"
          variant="subtle"
          icon="i-lucide-plus"
          :loading="applyingItemId === item.id"
          @click.stop="emit('apply', item)"
          title="이 항목을 해당 날짜의 일기 본문에 추가"
        >
          {{ compact ? '반영' : '일기 반영' }}
        </UButton>

        <UButton
          v-else
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-undo-2"
          :loading="unapplyingItemId === item.id"
          @click.stop="emit('unapply', item)"
          title="이 항목을 일기 및 타임라인에서 제외(반영 취소)"
        >
          {{ compact ? '취소' : '반영 취소' }}
        </UButton>

        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-camera"
          :loading="uploadingPhotoItemId === item.id"
          @click.stop="emit('attachPhoto', item)"
          title="이 항목에 사진 직접 첨부"
        />

        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-pencil"
          @click.stop="emit('edit', item)"
          title="정보 수정"
        >
          <span v-if="!compact">수정</span>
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

        <UButton
          v-if="!compact"
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-right"
          @click.stop="emit('goToJournal', item.journal_date)"
          title="해당 날짜 일기 화면으로 이동"
        >
          일기 보기
        </UButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import type { RefinedTimelineEvent } from '#shared/types/domain';

const props = defineProps<{
  items: RefinedTimelineEvent[];
  selectedIds: string[];
  focusedItemId?: string | null;
  compact?: boolean;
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

const getSourceIcon = (item: RefinedTimelineEvent) => {
  if (item.source === 'card' || item.amount) return 'i-lucide-credit-card';
  if (item.source === 'whatsapp') {
    if (item.category === 'media') return 'i-lucide-image';
    if (item.category === 'location') return 'i-lucide-map-pin';
    return 'i-lucide-message-circle';
  }
  return 'i-lucide-sticky-note';
};

const getSourceIconClass = (item: RefinedTimelineEvent) => {
  if (item.source === 'card' || item.amount) {
    return 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400';
  }
  if (item.source === 'whatsapp') {
    return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400';
  }
  return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
};

const getSourceBadgeClass = (item: RefinedTimelineEvent) => {
  if (item.source === 'card' || item.amount) {
    return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  }
  if (item.source === 'whatsapp') {
    return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
  }
  return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';
};

const getSourceLabel = (item: RefinedTimelineEvent) => {
  if (item.source === 'whatsapp') {
    if (item.category === 'media') return 'WhatsApp 사진';
    if (item.category === 'location') return 'WhatsApp 위치';
    return 'WhatsApp';
  }
  if (item.source === 'card') return '결제 / Pay';
  return '직접 기록';
};

const getWhatsAppSender = (item: RefinedTimelineEvent): string => {
  if (!item.metadata_json) return '';
  try {
    const meta = JSON.parse(item.metadata_json);
    return typeof meta?.senderName === 'string' ? meta.senderName : '';
  } catch {
    return '';
  }
};
</script>

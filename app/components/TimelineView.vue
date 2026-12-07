<template>
  <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col h-full">
    <!-- 헤더 -->
    <div class="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
      <div class="flex items-center gap-2">
        <div class="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
          <UIcon name="i-lucide-clock" class="text-base" />
        </div>
        <div>
          <h2 class="font-bold text-sm sm:text-base">오늘의 타임라인</h2>
          <p class="text-xs text-slate-400">시간순 행동 및 결제 기록</p>
        </div>
      </div>

      <div class="flex items-center gap-1.5">
        <!-- 이벤트 추가 버튼 -->
        <UButton
          size="xs"
          color="primary"
          icon="i-lucide-plus"
          @click="$emit('openAddModal')"
        >
          추가
        </UButton>
      </div>
    </div>

    <!-- 타임라인 컨텐츠 목록 -->
    <div class="flex-1 overflow-y-auto pr-1 space-y-3 custom-scrollbar min-h-[300px] max-h-[650px]">
      <div v-if="events.length === 0" class="flex flex-col items-center justify-center py-12 text-center text-slate-400">
        <UIcon name="i-lucide-calendar-x" class="text-3xl mb-2 text-slate-300 dark:text-slate-600" />
        <p class="text-sm font-medium">기록된 이벤트가 없습니다.</p>
        <p class="text-xs mt-1 text-slate-500 max-w-[200px]">우측 상단 [+ 추가] 버튼으로 이벤트를 등록해보세요.</p>
      </div>

      <div v-else class="relative pl-6 space-y-4 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
        <div
          v-for="(ev, idx) in events"
          :key="ev.id"
          class="relative group"
        >
          <!-- 타임라인 노드 점 & 노드 번호 (아이콘 대신 노드 번호 표시) -->
          <div
            v-if="ev.activity_node_number"
            class="absolute -left-6 top-1 w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-mono font-bold text-white shadow-sm ring-4 ring-white dark:ring-slate-900"
            :style="{ backgroundColor: getNodeColor(ev).color }"
            :title="`활동 노드 #${ev.activity_node_number} (${getNodeColor(ev).desc})`"
          >
            {{ ev.activity_node_number }}
          </div>
          <div
            v-else
            :class="[
              'absolute -left-6 top-1 w-6 h-6 rounded-full flex items-center justify-center text-xs shadow-sm ring-4 ring-white dark:ring-slate-900',
              getCategoryBadgeStyle(ev.category)
            ]"
            :title="getCategoryLabel(ev.category)"
          >
            <UIcon :name="getCategoryIcon(ev.category)" class="text-xs" />
          </div>

          <!-- 이벤트 본문 카드 -->
          <div class="bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3 transition-colors">
            <div class="flex items-start justify-between gap-2">
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <!-- activity에서 부여된 노드 번호 및 시간/상태 배지 (#1 · 22분 등) -->
                  <span
                    v-if="ev.activity_node_number"
                    class="text-[10px] font-extrabold px-1.5 py-0.2 rounded border inline-flex items-center gap-1"
                    :style="{
                      color: getNodeColor(ev).color,
                      borderColor: getNodeColor(ev).color + '40',
                      backgroundColor: getNodeColor(ev).color + '15'
                    }"
                    :title="`활동 내역 #${ev.activity_node_number}번 노드 (${getNodeColor(ev).desc})`"
                  >
                    <UIcon v-if="getNodeColor(ev).icon" :name="getNodeColor(ev).icon!" class="text-[11px]" />
                    #{{ ev.activity_node_number }} · {{ getNodeColor(ev).badgeText }}
                  </span>

                  <span class="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
                    {{ formatTime(ev.timestamp) }}
                  </span>
                  <span
                    :class="[
                      'text-[10px] font-medium px-1.5 py-0.2 rounded border',
                      getCategoryTagStyle(ev.category)
                    ]"
                  >
                    {{ getCategoryLabel(ev.category) }}
                  </span>
                  <span
                    v-if="ev.device_name || ev.user_name"
                    class="text-[10px] font-medium px-1.5 py-0.2 rounded border inline-flex items-center gap-1 opacity-90"
                    :style="{
                      borderColor: (ev.device_color || '#6366f1') + '50',
                      color: ev.device_color || '#6366f1',
                      backgroundColor: (ev.device_color || '#6366f1') + '15'
                    }"
                    :title="ev.user_name ? `${ev.user_name} (${ev.device_name || '기기'})` : (ev.device_name || undefined)"
                  >
                    <UIcon name="i-lucide-smartphone" class="text-[10px]" />
                    <span>{{ ev.device_name || ev.user_name }}</span>
                  </span>
                  <span v-if="ev.amount" class="text-xs font-bold text-amber-600 dark:text-amber-400 ml-auto sm:ml-0">
                    {{ ev.amount.toLocaleString() }}원
                  </span>
                </div>

                <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-1 truncate">
                  {{ ev.custom_title || ev.title }}
                </p>

                <p v-if="ev.description" class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words line-clamp-2">
                  {{ ev.description }}
                </p>

                <!-- 첨부 사진 썸네일 스트립 -->
                <div
                  v-if="ev.photos && ev.photos.length > 0"
                  class="flex items-center gap-1.5 mt-2 overflow-x-auto pb-0.5"
                >
                  <button
                    v-for="(photo, pIdx) in ev.photos.slice(0, 5)"
                    :key="photo.id"
                    type="button"
                    @click="openPhotoLightbox(ev, pIdx)"
                    class="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-teal-500 shrink-0 transition-all cursor-pointer"
                    :title="photo.caption || photo.original_name"
                  >
                    <img :src="photo.url" :alt="photo.original_name" class="w-full h-full object-cover" loading="lazy" />
                    <span
                      v-if="pIdx === 4 && ev.photos.length > 5"
                      class="absolute inset-0 bg-slate-950/60 text-white text-[10px] font-bold flex items-center justify-center"
                    >
                      +{{ ev.photos.length - 4 }}
                    </span>
                  </button>
                </div>
              </div>

              <!-- 카드 우측 액션 버튼들 (사진 첨부 / 수정 / 삭제) -->
              <div class="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  @click="triggerPhotoAttach(ev)"
                  class="text-slate-400 hover:text-teal-500 p-1 rounded hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors cursor-pointer"
                  title="이 위치/이벤트에 사진 첨부"
                >
                  <UIcon
                    :name="uploadingPhotoEventId === ev.id ? 'i-lucide-loader' : 'i-lucide-camera'"
                    :class="['text-xs', uploadingPhotoEventId === ev.id ? 'animate-spin text-teal-500' : '']"
                  />
                </button>

                <button
                  @click="openEditModal(ev)"
                  class="text-slate-400 hover:text-primary-500 p-1 rounded hover:bg-primary-50 dark:hover:bg-primary-950/50 transition-colors"
                  title="이벤트 수정"
                >
                  <UIcon name="i-lucide-pencil" class="text-xs" />
                </button>

                <button
                  @click="deleteEvent(ev.id)"
                  class="text-slate-400 hover:text-rose-500 p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                  title="이벤트 삭제"
                >
                  <UIcon name="i-lucide-trash-2" class="text-xs" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 이벤트 편집 모달 -->
    <EditEventModal
      :is-open="isEditModalOpen"
      :event-data="editingEvent"
      @close="isEditModalOpen = false"
      @updated="$emit('refresh')"
    />

    <!-- 사진 직접 첨부용 숨겨진 파일 입력 -->
    <input
      ref="photoFileInputRef"
      type="file"
      multiple
      accept="image/jpeg,image/png,image/webp,image/gif"
      class="hidden"
      @change="handlePhotoFilesSelected"
    />

    <!-- 사진 라이트박스 -->
    <PhotoLightboxModal
      :is-open="lightboxState.isOpen"
      :photos="lightboxState.photos"
      :initial-index="lightboxState.index"
      :place-title="lightboxState.placeTitle"
      @close="lightboxState.isOpen = false"
      @deleted="onPhotoDeleted"
      @updated="onPhotoCaptionUpdated"
    />
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import type { EventPhoto, TimelineEvent } from '#shared/types/domain';
import { getNodeColorInfo } from '~/utils/nodeColor';

const props = defineProps<{
  events: TimelineEvent[];
  currentDate: string;
}>();

const { currentColor } = useActivityTheme();
const { notifySuccess, notifyError, confirmAction } = useAppFeedback();

const getNodeColor = (ev: TimelineEvent) => {
  return getNodeColorInfo(
    Boolean(ev.is_start),
    Boolean(ev.is_end),
    ev.duration_minutes,
    ev.is_activity,
    ev.activity_type,
    ev.distance_meters,
    currentColor.value
  );
};

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'openAddModal'): void;
}>();

const isEditModalOpen = ref(false);
const editingEvent = ref<TimelineEvent | null>(null);

const openEditModal = (ev: TimelineEvent) => {
  editingEvent.value = { ...ev, journal_date: props.currentDate };
  isEditModalOpen.value = true;
};

const formatTime = (ts: string) => {
  if (!ts) return '';
  if (ts.includes('T')) {
    return ts.split('T')[1].substring(0, 5);
  }
  return dayjs(ts).format('HH:mm');
};

const getCategoryIcon = (category: string) => {
  switch (category) {
    case 'location': return 'i-lucide-map-pin';
    case 'expense': return 'i-lucide-credit-card';
    case 'meal': return 'i-lucide-utensils';
    case 'cafe': return 'i-lucide-coffee';
    case 'shopping': return 'i-lucide-shopping-bag';
    case 'transport': return 'i-lucide-car';
    case 'browse': return 'i-lucide-globe';
    case 'media': return 'i-lucide-music';
    default: return 'i-lucide-check-circle';
  }
};

const getCategoryBadgeStyle = (category: string) => {
  switch (category) {
    case 'location': return 'bg-emerald-500 text-white';
    case 'expense': return 'bg-amber-500 text-white';
    case 'meal': return 'bg-rose-500 text-white';
    case 'cafe': return 'bg-orange-500 text-white';
    case 'shopping': return 'bg-violet-500 text-white';
    case 'transport': return 'bg-sky-500 text-white';
    case 'browse': return 'bg-blue-500 text-white';
    default: return 'bg-indigo-500 text-white';
  }
};

const getCategoryTagStyle = (category: string) => {
  switch (category) {
    case 'location': return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800';
    case 'expense': return 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800';
    case 'meal': return 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800';
    case 'cafe': return 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-800';
    case 'shopping': return 'bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 border-violet-200 dark:border-violet-800';
    case 'transport': return 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-800';
    case 'browse': return 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800';
    default: return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
};

const getCategoryLabel = (category: string) => {
  switch (category) {
    case 'location': return '장소';
    case 'expense': return '지출';
    case 'meal': return '식사';
    case 'cafe': return '카페';
    case 'shopping': return '쇼핑';
    case 'transport': return '교통';
    case 'browse': return '웹';
    case 'media': return '미디어';
    default: return '기타';
  }
};

// 사진 직접 첨부 & 라이트박스
const photoFileInputRef = ref<HTMLInputElement | null>(null);
const photoTargetEvent = ref<TimelineEvent | null>(null);
const uploadingPhotoEventId = ref<string | null>(null);

const lightboxState = reactive<{
  isOpen: boolean;
  photos: EventPhoto[];
  index: number;
  placeTitle: string;
}>({
  isOpen: false,
  photos: [],
  index: 0,
  placeTitle: ''
});

const triggerPhotoAttach = (ev: TimelineEvent) => {
  photoTargetEvent.value = ev;
  photoFileInputRef.value?.click();
};

const handlePhotoFilesSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  const target = photoTargetEvent.value;
  if (!files.length || !target) return;

  uploadingPhotoEventId.value = target.id;
  try {
    const formData = new FormData();
    const lastModifiedMap: Record<string, number> = {};
    for (const f of files) {
      formData.append('files', f, f.name);
      lastModifiedMap[f.name] = f.lastModified;
    }
    formData.append('eventId', target.id);
    formData.append('lastModifiedMap', JSON.stringify(lastModifiedMap));

    const res = await $fetch<{ success: boolean; message: string }>('/api/photos/upload', {
      method: 'POST',
      body: formData
    });
    notifySuccess('사진 첨부 완료', res.message);
    emit('refresh');
  } catch (err: any) {
    notifyError('사진 첨부 실패', err?.data?.statusMessage || err?.message || '알 수 없는 오류');
  } finally {
    uploadingPhotoEventId.value = null;
    photoTargetEvent.value = null;
    input.value = '';
  }
};

const openPhotoLightbox = (ev: TimelineEvent, idx: number) => {
  if (!ev.photos || ev.photos.length === 0) return;
  lightboxState.photos = [...ev.photos];
  lightboxState.index = idx;
  lightboxState.placeTitle = ev.custom_title || ev.title;
  lightboxState.isOpen = true;
};

const onPhotoDeleted = (photoId: string) => {
  lightboxState.photos = lightboxState.photos.filter(p => p.id !== photoId);
  emit('refresh');
};

const onPhotoCaptionUpdated = ({ id, caption }: { id: string; caption: string }) => {
  const target = lightboxState.photos.find(p => p.id === id);
  if (target) target.caption = caption;
  emit('refresh');
};

const deleteEvent = async (id: string) => {
  const ok = await confirmAction({
    title: '타임라인 이벤트 삭제',
    message: '이 타임라인 이벤트를 삭제하시겠습니까?',
    confirmLabel: '삭제',
    destructive: true
  });
  if (!ok) return;
  try {
    await $fetch(`/api/events/${id}`, { method: 'DELETE' });
    notifySuccess('삭제 완료', '타임라인에서 이벤트가 제거되었습니다.');
    emit('refresh');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '알 수 없는 오류';
    notifyError('삭제 실패', msg);
  }
};
</script>

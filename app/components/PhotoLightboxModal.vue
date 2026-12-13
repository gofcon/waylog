<template>
  <Teleport to="body">
    <div
      v-if="isOpen && currentPhoto"
      class="fixed inset-0 z-50 bg-zinc-950/90 backdrop-blur-sm flex items-center justify-center p-4"
      @click.self="emit('close')"
    >
      <div class="relative w-full max-w-4xl bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        <!-- 상단 헤더 -->
        <div class="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-800 text-zinc-200 text-xs">
          <div class="flex items-center gap-2 min-w-0">
            <UIcon name="i-lucide-image" class="text-primary-400 shrink-0" />
            <span class="font-bold truncate">{{ placeTitle || currentPhoto.original_name }}</span>
            <span
              v-if="currentPhoto.storage_type === 'external_ref'"
              class="px-1.5 py-0.5 rounded bg-primary-950/80 text-primary-300 border border-primary-800 text-[10px] font-semibold shrink-0"
              :title="currentPhoto.external_path || '외부 폴더 원본 참조'"
            >
              외부 폴더 참조
            </span>
            <span v-if="photos.length > 1" class="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono text-[10px]">
              {{ currentIndex + 1 }} / {{ photos.length }}
            </span>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              :loading="isDeleting"
              @click="handleDelete"
              title="이 사진 삭제"
            >
              삭제
            </UButton>
            <button
              type="button"
              @click="emit('close')"
              class="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              aria-label="닫기"
            >
              <UIcon name="i-lucide-x" class="text-base" />
            </button>
          </div>
        </div>

        <!-- 이미지 뷰어 영역 -->
        <div class="relative flex-1 bg-black flex items-center justify-center min-h-[320px] max-h-[68vh] overflow-hidden select-none">
          <img
            :src="currentPhoto.url"
            :alt="currentPhoto.caption || currentPhoto.original_name"
            class="max-w-full max-h-[68vh] object-contain"
          />

          <button
            v-if="photos.length > 1"
            type="button"
            @click="prevPhoto"
            class="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-zinc-900/75 hover:bg-zinc-800 text-white flex items-center justify-center shadow-md cursor-pointer"
            aria-label="이전 사진"
          >
            <UIcon name="i-lucide-chevron-left" class="text-lg" />
          </button>

          <button
            v-if="photos.length > 1"
            type="button"
            @click="nextPhoto"
            class="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-zinc-900/75 hover:bg-zinc-800 text-white flex items-center justify-center shadow-md cursor-pointer"
            aria-label="다음 사진"
          >
            <UIcon name="i-lucide-chevron-right" class="text-lg" />
          </button>
        </div>

        <!-- 하단 메타데이터 & 캡션 편집 -->
        <div class="p-3.5 bg-zinc-900 border-t border-zinc-800 space-y-2.5 text-xs">
          <div class="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span class="truncate max-w-[220px]" :title="currentPhoto.original_name">
              📄 {{ currentPhoto.original_name }}
            </span>
            <span v-if="currentPhoto.taken_at" class="font-mono">
              🕒 {{ currentPhoto.taken_at.replace('T', ' ') }}
            </span>
            <span v-if="currentPhoto.lat && currentPhoto.lng" class="font-mono">
              📍 {{ currentPhoto.lat.toFixed(4) }}, {{ currentPhoto.lng.toFixed(4) }}
            </span>
          </div>

          <div class="flex items-center gap-2">
            <input
              type="text"
              v-model="captionInput"
              @keyup.enter="saveCaption"
              placeholder="사진 메모(캡션) 입력..."
              class="flex-1 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            <UButton
              size="xs"
              color="primary"
              variant="soft"
              icon="i-lucide-check"
              :loading="isSavingCaption"
              @click="saveCaption"
            >
              메모 저장
            </UButton>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { EventPhoto } from '#shared/types/domain';

const props = defineProps<{
  isOpen: boolean;
  photos: EventPhoto[];
  initialIndex?: number;
  placeTitle?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'deleted', photoId: string): void;
  (e: 'updated', payload: { id: string; caption: string }): void;
}>();

const { notifySuccess, notifyError, confirmAction } = useAppFeedback();

const currentIndex = ref(0);
const captionInput = ref('');
const isDeleting = ref(false);
const isSavingCaption = ref(false);

const currentPhoto = computed(() => props.photos[currentIndex.value] || null);

watch(
  () => [props.isOpen, props.initialIndex, props.photos.length],
  () => {
    if (props.isOpen) {
      const idx = props.initialIndex ?? 0;
      currentIndex.value = Math.max(0, Math.min(idx, Math.max(0, props.photos.length - 1)));
      captionInput.value = currentPhoto.value?.caption || '';
    }
  },
  { immediate: true }
);

watch(currentPhoto, (photo) => {
  captionInput.value = photo?.caption || '';
});

const prevPhoto = () => {
  if (props.photos.length <= 1) return;
  currentIndex.value = (currentIndex.value - 1 + props.photos.length) % props.photos.length;
};

const nextPhoto = () => {
  if (props.photos.length <= 1) return;
  currentIndex.value = (currentIndex.value + 1) % props.photos.length;
};

const onKeydown = (e: KeyboardEvent) => {
  if (!props.isOpen) return;
  if (e.key === 'Escape') emit('close');
  else if (e.key === 'ArrowLeft') prevPhoto();
  else if (e.key === 'ArrowRight') nextPhoto();
};

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));

const saveCaption = async () => {
  if (!currentPhoto.value) return;
  isSavingCaption.value = true;
  try {
    await $fetch(`/api/photos/${currentPhoto.value.id}`, {
      method: 'PATCH',
      body: { caption: captionInput.value }
    });
    emit('updated', { id: currentPhoto.value.id, caption: captionInput.value });
    notifySuccess('사진 메모 저장', '사진 메모가 저장되었습니다.');
  } catch (err: any) {
    notifyError('메모 저장 실패', err?.data?.statusMessage || err?.message || '오류가 발생했습니다.');
  } finally {
    isSavingCaption.value = false;
  }
};

const handleDelete = async () => {
  if (!currentPhoto.value) return;
  const isExternalRef = currentPhoto.value.storage_type === 'external_ref';
  const ok = await confirmAction({
    title: isExternalRef ? '사진 연결 해제' : '사진 삭제',
    message: isExternalRef
      ? `"${currentPhoto.value.original_name}" 사진의 타임라인 연결을 해제하시겠습니까?\n(외부 폴더의 원본 사진 파일은 삭제되지 않습니다.)`
      : `"${currentPhoto.value.original_name}" 사진을 삭제하시겠습니까?`,
    confirmLabel: isExternalRef ? '연결 해제' : '삭제',
    destructive: true
  });
  if (!ok) return;

  isDeleting.value = true;
  const targetId = currentPhoto.value.id;
  try {
    const res = await $fetch<{ success: boolean; message?: string }>(`/api/photos/${targetId}`, { method: 'DELETE' });
    notifySuccess(isExternalRef ? '사진 연결 해제 완료' : '사진 삭제 완료', res.message || '처리되었습니다.');
    emit('deleted', targetId);
    if (props.photos.length <= 1) {
      emit('close');
    } else if (currentIndex.value >= props.photos.length - 1) {
      currentIndex.value = Math.max(0, currentIndex.value - 1);
    }
  } catch (err: any) {
    notifyError('사진 삭제 실패', err?.data?.statusMessage || err?.message || '오류가 발생했습니다.');
  } finally {
    isDeleting.value = false;
  }
};
</script>

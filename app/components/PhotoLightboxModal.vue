<template>
  <!-- 드로어 · 다른 창 위에서도 눌리도록 UModal 로, 열 때 만들어 맨 위에 놓음 -->
  <UModal
    v-if="isOpen && currentPhoto"
    open
    :title="placeTitle || currentPhoto?.original_name"
    :ui="{ overlay: 'bg-black/90 backdrop-blur-sm', content: 'max-w-4xl bg-neutral-900 ring-neutral-800 divide-neutral-800 rounded-2xl' }"
    @update:open="value => { if (!value) emit('close') }"
  >
    <template #content>
      <div v-if="currentPhoto" class="min-h-0 flex flex-col overflow-y-auto">
        <!-- 상단 헤더 -->
        <div class="flex items-center justify-between gap-3 px-4 py-3 border-b border-neutral-800 text-neutral-200 text-xs">
          <div class="flex items-center gap-2 min-w-0">
            <GIconText
              icon="i-lucide-image"
              icon-class="text-primary-400"
              :label="placeTitle || currentPhoto.original_name"
              class="font-bold gap-2"
            />
            <span
              v-if="currentPhoto.storage_type === 's3_ref'"
              class="px-1.5 py-0.5 rounded bg-primary-950/80 text-primary-300 border border-primary-800 text-[10px] font-semibold shrink-0"
              :title="currentPhoto.external_path || $t('diary.photoModal.externalRefTooltip')"
            >
              {{ $t('diary.photoModal.externalRefBadge') }}
            </span>
            <span v-if="photos.length > 1" class="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 font-mono text-[10px]">
              {{ currentIndex + 1 }} / {{ photos.length }}
            </span>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <!-- 화면별 추가 동작 (예: 활동 > 사진의 선택 토글) -->
            <slot name="actions" :photo="currentPhoto" :index="currentIndex" />
            <UButton
              v-if="!readonly"
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              :loading="isDeleting"
              :title="$t('diary.photoModal.deleteTooltip')"
              @click="handleDelete"
            >
              {{ $t('diary.photoModal.delete') }}
            </UButton>
            <UButton
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              size="sm"
              square
              class="p-1.5 rounded-lg text-muted dark:text-neutral-400 hover:text-white hover:bg-neutral-800 cursor-pointer"
              :aria-label="$t('diary.photoModal.close')"
              @click="emit('close')"
            />
          </div>
        </div>

        <!-- 이미지 뷰어 영역 -->
        <div class="relative flex-1 bg-black flex items-center justify-center shrink-0 min-h-[240px] lg:min-h-[320px] max-h-[68vh] overflow-hidden select-none">
          <NuxtImg
            provider="none"
            :src="currentPhoto.url"
            :alt="currentPhoto.caption || currentPhoto.original_name"
            class="max-w-full max-h-[68vh] object-contain"
          />

          <UButton
            v-if="photos.length > 1"
            icon="i-lucide-chevron-left"
            color="neutral"
            variant="ghost"
            size="md"
            square
            class="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-neutral-900/75 hover:bg-neutral-800 text-white hover:text-white justify-center shadow-md cursor-pointer"
            :aria-label="$t('diary.photoModal.prevPhoto')"
            @click="prevPhoto"
          />

          <UButton
            v-if="photos.length > 1"
            icon="i-lucide-chevron-right"
            color="neutral"
            variant="ghost"
            size="md"
            square
            class="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-neutral-900/75 hover:bg-neutral-800 text-white hover:text-white justify-center shadow-md cursor-pointer"
            :aria-label="$t('diary.photoModal.nextPhoto')"
            @click="nextPhoto"
          />
        </div>

        <!-- 하단 메타데이터 & 캡션 편집 -->
        <div class="p-3.5 bg-neutral-900 border-t border-neutral-800 space-y-2.5 text-xs">
          <div class="flex flex-wrap items-center gap-3 text-[11px] text-muted dark:text-neutral-400">
            <span class="truncate max-w-[220px]" :title="currentPhoto.original_name">
              📄 {{ currentPhoto.original_name }}
            </span>
            <span v-if="currentPhoto.taken_at" class="font-mono">
              🕒 {{ currentPhoto.taken_at.slice(0, 16).replace('T', ' ') }}
            </span>
            <span v-if="currentPhoto.lat && currentPhoto.lng" class="font-mono">
              📍 {{ currentPhoto.lat.toFixed(4) }}, {{ currentPhoto.lng.toFixed(4) }}
            </span>
          </div>

          <div v-if="!readonly" class="flex items-center gap-2">
            <UInput
              v-model="captionInput"
              type="text"
              size="xs"
              :placeholder="$t('diary.photoModal.captionPlaceholder')"
              class="flex-1"
              :ui="{ base: 'bg-neutral-800 border-neutral-700 ring-neutral-700 text-neutral-100 placeholder:text-neutral-500' }"
              @keyup.enter="saveCaption"
            />
            <UButton
              size="xs"
              color="primary"
              variant="soft"
              icon="i-lucide-check"
              :loading="isSavingCaption"
              @click="saveCaption"
            >
              {{ $t('diary.photoModal.saveCaption') }}
            </UButton>
          </div>

          <!-- 본인 사진만 조직 공유 여부 변경 (기본: 공유) -->
          <USwitch
            v-if="!readonly && canEditCurrent"
            :model-value="isCurrentShared"
            size="xs"
            :loading="isSavingShare"
            :label="$t('diary.photoModal.shareLabel')"
            :description="$t('diary.photoModal.shareHint')"
            :ui="{ label: 'text-neutral-200', description: 'text-neutral-400' }"
            @update:model-value="toggleShare"
          />
        </div>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import type { EventPhoto } from '#shared/types/domain'

const props = defineProps<{
  isOpen: boolean
  photos: EventPhoto[]
  initialIndex?: number
  placeTitle?: string
  /** 보기 전용 (캡션 · 공유 · 삭제 숨김) — 아직 장소에 연결되지 않은 클라우드 사진 등 */
  readonly?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'deleted', photoId: string): void
  (e: 'updated', payload: { id: string, caption: string }): void
}>()

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()

const currentIndex = ref(0)
const captionInput = ref('')
const isDeleting = ref(false)
const isSavingCaption = ref(false)

const currentPhoto = computed(() => props.photos[currentIndex.value] || null)

const { user } = useAuth()
const isSavingShare = ref(false)
// 서버 응답으로 바뀐 공유 상태 (props 직접 변경 대신 로컬 보관)
const sharedOverrides = ref<Record<string, boolean>>({})
const canEditCurrent = computed(() => {
  const owner = currentPhoto.value?.user_id
  return Boolean(currentPhoto.value) && (!owner || owner === user.value?.id)
})
const isCurrentShared = computed(() => {
  const photo = currentPhoto.value
  if (!photo) return true
  return sharedOverrides.value[photo.id] ?? Number(photo.is_shared ?? 1) === 1
})

const toggleShare = async (value: boolean) => {
  const photo = currentPhoto.value
  if (!photo) return
  isSavingShare.value = true
  try {
    await $fetch(`/api/photos/${photo.id}`, { method: 'PATCH', body: { isShared: value } })
    sharedOverrides.value = { ...sharedOverrides.value, [photo.id]: value }
  } catch (err: unknown) {
    notify.error(t('diary.photoModal.toast.shareFailTitle'), toErrorMessage(err, t('diary.photoModal.toast.genericError')))
  } finally {
    isSavingShare.value = false
  }
}

watch(
  () => [props.isOpen, props.initialIndex, props.photos.length],
  () => {
    if (props.isOpen) {
      const idx = props.initialIndex ?? 0
      currentIndex.value = Math.max(0, Math.min(idx, Math.max(0, props.photos.length - 1)))
      captionInput.value = currentPhoto.value?.caption || ''
    }
  },
  { immediate: true }
)

watch(currentPhoto, (photo) => {
  captionInput.value = photo?.caption || ''
})

const prevPhoto = () => {
  if (props.photos.length <= 1) return
  currentIndex.value = (currentIndex.value - 1 + props.photos.length) % props.photos.length
}

const nextPhoto = () => {
  if (props.photos.length <= 1) return
  currentIndex.value = (currentIndex.value + 1) % props.photos.length
}

const onKeydown = (e: KeyboardEvent) => {
  // 사진 메모를 쓰는 중에는 화살표로 사진을 넘기지 않음
  if (!props.isOpen || e.target instanceof HTMLInputElement) return
  if (e.key === 'ArrowLeft') prevPhoto()
  else if (e.key === 'ArrowRight') nextPhoto()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

const saveCaption = async () => {
  if (!currentPhoto.value) return
  isSavingCaption.value = true
  try {
    await $fetch(`/api/photos/${currentPhoto.value.id}`, {
      method: 'PATCH',
      body: { caption: captionInput.value }
    })
    emit('updated', { id: currentPhoto.value.id, caption: captionInput.value })
    notify.success(t('diary.photoModal.toast.captionSavedTitle'), t('diary.photoModal.toast.captionSavedDesc'))
  } catch (err: unknown) {
    notify.error(t('diary.photoModal.toast.captionSaveFailTitle'), toErrorMessage(err, t('diary.photoModal.toast.genericError')))
  } finally {
    isSavingCaption.value = false
  }
}

const handleDelete = async () => {
  if (!currentPhoto.value) return
  const isExternalRef = currentPhoto.value.storage_type === 's3_ref'
  const ok = await confirm({
    title: isExternalRef ? t('diary.photoModal.confirm.unlinkTitle') : t('diary.photoModal.confirm.deleteTitle'),
    description: isExternalRef
      ? t('diary.photoModal.confirm.unlinkMessage', { name: currentPhoto.value.original_name })
      : t('diary.photoModal.confirm.deleteMessage', { name: currentPhoto.value.original_name }),
    confirmLabel: isExternalRef ? t('diary.photoModal.confirm.unlinkLabel') : t('diary.photoModal.confirm.deleteLabel'),
    destructive: true
  })
  if (!ok) return

  isDeleting.value = true
  const targetId = currentPhoto.value.id
  try {
    const res = await $fetch<{ success: boolean, message?: string }>(`/api/photos/${targetId}`, { method: 'DELETE' })
    notify.success(
      isExternalRef ? t('diary.photoModal.toast.unlinkSuccessTitle') : t('diary.photoModal.toast.deleteSuccessTitle'),
      res.message || t('diary.photoModal.toast.processedFallback')
    )
    emit('deleted', targetId)
    if (props.photos.length <= 1) {
      emit('close')
    } else if (currentIndex.value >= props.photos.length - 1) {
      currentIndex.value = Math.max(0, currentIndex.value - 1)
    }
  } catch (err: unknown) {
    notify.error(t('diary.photoModal.toast.deleteFailTitle'), toErrorMessage(err, t('diary.photoModal.toast.genericError')))
  } finally {
    isDeleting.value = false
  }
}
</script>

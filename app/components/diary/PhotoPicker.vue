<template>
  <UModal v-model:open="isOpen" :title="$t('diary.editor.photo.title')" :description="$t('diary.editor.photo.description')">
    <template #body>
      <div class="flex flex-col gap-4">
        <!-- 그날 장소에 이미 연결된 사진 -->
        <div v-if="dayPhotos.length" class="grid grid-cols-3 lg:grid-cols-4 gap-2 max-h-80 overflow-y-auto custom-scrollbar">
          <UButton
            v-for="photo in dayPhotos"
            :key="photo.id"
            color="neutral"
            variant="ghost"
            class="p-0 aspect-square overflow-hidden"
            :title="photo.caption || photo.original_name"
            :aria-label="photo.caption || photo.original_name"
            @click="pick(photo)"
          >
            <NuxtImg
              :src="photo.url"
              :alt="photo.caption || photo.original_name"
              provider="none"
              loading="lazy"
              class="size-full object-cover"
            />
          </UButton>
        </div>
        <GLoading v-else-if="isLoading" variant="inline" />
        <p v-else class="text-sm text-muted">
          {{ $t('diary.editor.photo.empty') }}
        </p>

        <!-- 새 사진: 찍은 시각 · 위치로 장소를 찾고, 못 찾으면 고르게 함 -->
        <template v-if="canUpload && placeOptions.length">
          <USeparator />
          <UFileUpload
            v-if="!pending"
            v-model="file"
            accept="image/*"
            icon="i-lucide-image-up"
            :label="isUploading ? $t('diary.editor.photo.uploading') : $t('diary.editor.photo.upload')"
            :disabled="isUploading"
            :preview="false"
            class="min-h-28"
            @update:model-value="upload"
          />
          <UFormField v-else :label="$t('diary.editor.photo.choosePlace', { name: pending.fileName })">
            <div class="flex items-center gap-2">
              <USelect
                v-model="placeId"
                :items="placeOptions"
                :placeholder="$t('diary.editor.photo.placePlaceholder')"
                class="flex-1 min-w-0"
              />
              <UButton :disabled="!placeId" :loading="isUploading" @click="attachToPlace">
                {{ $t('diary.editor.photo.insert') }}
              </UButton>
            </div>
          </UFormField>
        </template>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import type { EventPhoto, TimelineEvent } from '#shared/types/domain'
import type { PhotoUploadResponse, UnmatchedUploadedPhoto } from '~/composables/usePhotoUpload'

const props = defineProps<{
  events: TimelineEvent[]
  date: string
}>()
const emit = defineEmits<{
  (e: 'select', photo: EventPhoto): void
  (e: 'uploaded'): void
}>()
const isOpen = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const notify = useNotify()
const { canUpload } = useUserStorage()
const { uploadPhotos, completePresignedPhotoToEvent } = usePhotoUpload()

// 일기에 아직 반영하지 않은 장소까지 그날 전체
const { data, pending: isLoading, execute } = useLazyFetch<{ activities: TimelineEvent[] }>('/api/activities', {
  query: computed(() => ({ type: 'timeline', date: props.date })),
  immediate: false,
  watch: false
})
const dayEvents = computed(() => {
  const byId = new Map([...props.events, ...(data.value?.activities || [])].map(e => [e.id, e]))
  return [...byId.values()]
    .filter(e => e.journal_date === props.date)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
})
const dayPhotos = computed(() => dayEvents.value.flatMap(e => e.photos || []))
const placeOptions = computed(() => dayEvents.value.filter(e => e.category === 'location').map(e => ({
  label: `${e.timestamp.slice(11, 16)} ${e.custom_title || e.title}`.trim(),
  value: e.id
})))

const file = ref<File | null>(null)
const isUploading = ref(false)
const pending = ref<UnmatchedUploadedPhoto>()
const placeId = ref<string>()

watch(isOpen, (open) => {
  if (open) {
    void execute()
    return
  }
  file.value = null
  pending.value = undefined
  placeId.value = undefined
})

const pick = (photo: EventPhoto) => {
  emit('select', photo)
  isOpen.value = false
}

const run = async (request: () => Promise<PhotoUploadResponse>) => {
  isUploading.value = true
  try {
    const res = await request()
    const photo = res.attached[0]?.photo
    if (photo) {
      pick(photo)
      emit('uploaded')
    } else if (res.unmatched[0]?.photoId && !pending.value) {
      pending.value = res.unmatched[0]
    } else {
      notify.error(t('diary.editor.photo.failed'), res.errors?.[0]?.message || res.message)
    }
  } catch (err) {
    notify.fromError(err, t('diary.editor.photo.failed'))
  } finally {
    isUploading.value = false
    file.value = null
  }
}

const upload = (value: File | null | undefined) => {
  if (value) void run(() => uploadPhotos([value], { date: props.date }))
}
const attachToPlace = () => {
  const target = pending.value
  const eventId = placeId.value
  if (target && eventId) void run(() => completePresignedPhotoToEvent(target, eventId))
}
</script>

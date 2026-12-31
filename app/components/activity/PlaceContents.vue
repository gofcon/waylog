<template>
  <!-- 장소 창 안: 이 장소에 붙은 메시지 · 사진 (붙이고 떼면 바로 저장) -->
  <div class="space-y-4 text-sm">
    <section>
      <header class="flex items-center justify-between min-h-8">
        <GIconText
          as="h4"
          icon="i-lucide-message-circle"
          class="gap-1.5 text-xs font-semibold text-toned"
          :label="$t('activity.placeContents.messages', { count: messageRows.length })"
        />
        <UButton
          v-if="!readonly && otherMessages.length > 0"
          size="sm"
          color="neutral"
          variant="ghost"
          :icon="isPicking ? 'i-lucide-x' : 'i-lucide-plus'"
          :aria-label="$t('activity.placeContents.attachMessage')"
          :title="$t('activity.placeContents.attachMessage')"
          :aria-expanded="isPicking"
          @click="isPicking = !isPicking"
        />
      </header>
      <USelect
        v-if="isPicking"
        :model-value="undefined"
        :items="otherMessages"
        :placeholder="$t('activity.placeContents.attachMessage')"
        icon="i-lucide-plus"
        class="w-full mb-1"
        :loading="isAttaching"
        :disabled="isAttaching"
        @update:model-value="attachMessage"
      />
      <GLoading v-if="isLoading && messageRows.length === 0" variant="inline" />
      <p v-else-if="messageRows.length === 0" class="text-xs text-muted">
        {{ $t('activity.placeContents.noMessages') }}
      </p>
      <ul v-else class="divide-y divide-default">
        <li v-for="message in messageRows" :key="message.id">
          <UButton
            color="neutral"
            variant="ghost"
            class="w-full items-center gap-2 px-1 py-2 font-normal text-left"
            trailing-icon="i-lucide-chevron-right"
            :loading="openingId === message.id"
            trailing
            :title="$t('activity.placeContents.openMessage')"
            @click="openMessage(message.id)"
          >
            <GTime :value="message.timestamp" format="time" class="shrink-0 font-mono text-xs text-muted" />
            <span class="flex-1 min-w-0">
              <span class="block truncate font-medium text-highlighted">{{ message.title }}</span>
              <span v-if="message.description" class="block truncate text-xs text-muted">{{ message.description }}</span>
            </span>
          </UButton>
        </li>
      </ul>
    </section>

    <USeparator />

    <section>
      <header class="flex items-center justify-between min-h-8">
        <GIconText
          as="h4"
          icon="i-lucide-images"
          class="gap-1.5 text-xs font-semibold text-toned"
          :label="$t('activity.placeContents.photos', { count: photos.length })"
        />
        <UButton
          v-if="!readonly && canUpload"
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-lucide-plus"
          :loading="isUploading"
          :aria-label="$t('activity.placeContents.addPhoto')"
          :title="$t('activity.placeContents.addPhoto')"
          @click="fileInput?.click()"
        />
        <input
          ref="fileInput"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif"
          class="hidden"
          @change="addPhotos"
        >
      </header>
      <p v-if="photos.length === 0" class="text-xs text-muted">
        {{ $t('activity.placeContents.noPhotos') }}
      </p>
      <ul v-else class="grid grid-cols-4 gap-2">
        <li v-for="(photo, index) in photos" :key="photo.id" class="relative aspect-square">
          <UButton
            color="neutral"
            variant="ghost"
            class="size-full p-0 overflow-hidden"
            :aria-label="photo.caption || photo.original_name"
            :title="photo.caption || photo.original_name"
            @click="lightboxIndex = index"
          >
            <NuxtImg
              provider="none"
              :src="photo.url"
              :alt="photo.caption || photo.original_name"
              loading="lazy"
              class="size-full object-cover"
            />
          </UButton>
          <UButton
            v-if="!readonly"
            size="xs"
            color="neutral"
            variant="solid"
            icon="i-lucide-unlink"
            class="absolute top-1 right-1"
            :loading="busyPhotoId === photo.id"
            :aria-label="$t('activity.placeContents.detach')"
            :title="$t('activity.placeContents.detach')"
            @click="detachPhoto(photo)"
          />
        </li>
      </ul>
    </section>

    <PhotoLightboxModal
      :is-open="lightboxIndex !== null"
      :photos="photos"
      :initial-index="lightboxIndex ?? 0"
      :place-title="place.custom_title || place.title"
      :readonly="readonly"
      @close="lightboxIndex = null"
      @deleted="onPhotoDeleted"
      @updated="onCaptionUpdated"
    />
  </div>
</template>

<script setup lang="ts">
import type { EventPhoto, RefinedTimelineEvent, TimelineEvent } from '#shared/types/domain'

const props = defineProps<{
  place: TimelineEvent | RefinedTimelineEvent
  readonly?: boolean
}>()
const emit = defineEmits<{
  changed: []
  openMessage: [message: RefinedTimelineEvent]
}>()

const { t } = useI18n()
const f = useFormat()
const notify = useNotify()
const eventApi = useEventApi()
const { canUpload } = useUserStorage()
const { uploadPhotos } = usePhotoUpload()

// ---------- 메시지 ----------
/** 그날 메시지 전체. 받기 전에는 null */
const messages = ref<RefinedTimelineEvent[] | null>(null)
const isLoading = ref(false)

// 목록에서 하나로 합쳐진 방문에 붙은 것까지 이 장소의 것
const placeIds = computed(() => new Set([props.place.id, ...('merged_node_ids' in props.place ? props.place.merged_node_ids || [] : [])]))
const isLinkedHere = (message: RefinedTimelineEvent) => placeIds.value.has(message.node_event_id || '')
const linkedMessages = computed(() => (messages.value || []).filter(isLinkedHere))
// 받는 동안은 목록 화면이 이미 가진 요약을 바로 보여 줌
const messageRows = computed(() => messages.value
  ? linkedMessages.value.map(({ id, timestamp, title, custom_title, description }) => ({ id, timestamp, title: custom_title || title, description }))
  : props.place.linked_items || [])
const otherMessages = computed(() => (messages.value || [])
  .filter(message => !isLinkedHere(message) && message.can_modify !== false)
  .map(message => ({
    label: [f.time(message.timestamp), message.custom_title || message.title, message.node_title ? `(${message.node_title})` : ''].filter(Boolean).join(' '),
    value: message.id
  })))

const loadMessages = async () => {
  isLoading.value = true
  try {
    const res = await $fetch<{ activities: RefinedTimelineEvent[] }>('/api/activities', {
      query: { type: 'messages', date: props.place.journal_date, sort: 'asc', lite: true }
    })
    messages.value = res.activities
  } catch (err) {
    notify.fromError(err, t('activity.placeContents.loadFailed'))
  } finally {
    isLoading.value = false
  }
}
let firstLoad: Promise<void> | null = null
const dayPlaces = useDayPlaces()
onMounted(() => {
  firstLoad = loadMessages()
  // 메시지 화면의 '연결된 장소'가 바로 보이게 미리 받아 둠
  if (!props.readonly) dayPlaces.load(props.place.journal_date).catch(() => null)
})

const openingId = ref<string | null>(null)
const openMessage = async (id: string) => {
  openingId.value = id
  if (!messages.value) await (isLoading.value ? firstLoad : loadMessages())
  // 기다리는 사이 다른 것을 눌렀으면 그것만 엶
  if (openingId.value !== id) return
  openingId.value = null
  const message = messages.value?.find(item => item.id === id)
  if (message) emit('openMessage', message)
}

const reload = async () => {
  await loadMessages()
  emit('changed')
}

defineExpose({ reload })

// 붙일 메시지 고르기: 하나 붙이면 닫힘
const isPicking = ref(false)
const isAttaching = ref(false)
const attachMessage = async (id: unknown) => {
  isAttaching.value = true
  try {
    await eventApi.linkNode(String(id), props.place.id)
    isPicking.value = false
    await reload()
  } catch (err) {
    notify.fromError(err, t('activity.nodeLink.saveFailTitle'))
  } finally {
    isAttaching.value = false
  }
}

// ---------- 사진 ----------
const photos = ref<EventPhoto[]>([...(props.place.photos || [])])
const lightboxIndex = ref<number | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const isUploading = ref(false)

const onPhotoDeleted = (id: string) => {
  photos.value = photos.value.filter(photo => photo.id !== id)
  if (photos.value.length === 0) lightboxIndex.value = null
  emit('changed')
}
const onCaptionUpdated = ({ id, caption }: { id: string, caption: string }) => {
  photos.value = photos.value.map(photo => photo.id === id ? { ...photo, caption } : photo)
  emit('changed')
}

const busyPhotoId = ref<string | null>(null)
const detachPhoto = async (photo: EventPhoto) => {
  busyPhotoId.value = photo.id
  try {
    await $fetch(`/api/photos/${encodeURIComponent(photo.id)}`, { method: 'PATCH', body: { eventId: null } })
    onPhotoDeleted(photo.id)
  } catch (err) {
    notify.fromError(err, t('activity.nodeLink.saveFailTitle'))
  } finally {
    busyPhotoId.value = null
  }
}

const addPhotos = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  if (files.length === 0) return
  isUploading.value = true
  try {
    const res = await uploadPhotos(files, { eventId: props.place.id, date: props.place.journal_date })
    photos.value = [...photos.value, ...res.attached.map(item => item.photo)]
    emit('changed')
  } catch (err) {
    notify.fromError(err, t('activity.workspace.photoAttachFailTitle'))
  } finally {
    isUploading.value = false
    input.value = ''
  }
}
</script>

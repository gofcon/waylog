<template>
  <!-- 장소 수정 창 안: 이 장소에 붙은 메시지 · 사진 보기, 떼기, 붙이기 (누르면 바로 저장) -->
  <div class="space-y-4">
    <section class="space-y-2">
      <GIconText
        as="h4"
        icon="i-lucide-message-circle"
        class="gap-1.5 text-xs font-semibold text-toned"
        :label="$t('activity.placeContents.messages', { count: linkedMessages.length })"
      />
      <GLoading v-if="isLoading" variant="inline" />
      <p v-else-if="linkedMessages.length === 0" class="text-xs text-muted">
        {{ $t('activity.placeContents.noMessages') }}
      </p>
      <ul v-else class="divide-y divide-default">
        <li v-for="message in linkedMessages" :key="message.id" class="flex items-start gap-2 py-2">
          <div class="flex-1 min-w-0">
            <p class="flex items-baseline gap-2">
              <GTime :value="message.timestamp" format="time" class="shrink-0 font-mono text-xs text-muted" />
              <span class="font-semibold break-words min-w-0">{{ message.custom_title || message.title }}</span>
            </p>
            <ActivityExpandableText v-if="message.description" :text="message.description" class="text-xs text-toned mt-0.5" />
          </div>
          <template v-if="message.can_modify !== false">
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-pencil"
              :aria-label="$t('activity.messageList.editTooltip')"
              :title="$t('activity.messageList.editTooltip')"
              @click="editingMessage = message"
            />
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-unlink"
              :loading="busyId === message.id"
              :aria-label="$t('activity.placeContents.detach')"
              :title="$t('activity.placeContents.detach')"
              @click="linkMessage(message, null)"
            />
          </template>
        </li>
      </ul>
      <USelect
        v-if="!readonly && otherMessages.length > 0"
        :key="pickerKey"
        :model-value="undefined"
        :items="otherMessages"
        :placeholder="$t('activity.placeContents.attachMessage')"
        icon="i-lucide-plus"
        size="sm"
        class="w-full"
        :disabled="Boolean(busyId)"
        @update:model-value="attachMessage"
      />
    </section>

    <section class="space-y-2">
      <GIconText
        as="h4"
        icon="i-lucide-images"
        class="gap-1.5 text-xs font-semibold text-toned"
        :label="$t('activity.placeContents.photos', { count: photos.length })"
      />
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
            :loading="busyId === photo.id"
            :aria-label="$t('activity.placeContents.detach')"
            :title="$t('activity.placeContents.detach')"
            @click="detachPhoto(photo)"
          />
        </li>
      </ul>
      <template v-if="!readonly && canUpload">
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-image-up"
          :label="$t('activity.placeContents.addPhoto')"
          :loading="isUploading"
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
      </template>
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
    <EditEventModal
      v-if="editingMessage"
      is-open
      :event-data="editingMessage"
      @close="editingMessage = null"
      @updated="reload"
    />
  </div>
</template>

<script setup lang="ts">
import type { EventPhoto, RefinedTimelineEvent, TimelineEvent } from '#shared/types/domain'

const props = defineProps<{
  place: TimelineEvent | RefinedTimelineEvent
  readonly?: boolean
}>()
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const f = useFormat()
const notify = useNotify()
const eventApi = useEventApi()
const { canUpload } = useUserStorage()
const { uploadPhotos } = usePhotoUpload()

// ---------- 메시지 ----------
const messages = ref<RefinedTimelineEvent[]>([])
const isLoading = ref(true)
const busyId = ref<string | null>(null)
const editingMessage = ref<RefinedTimelineEvent | null>(null)

// 목록에서 하나로 합쳐진 방문에 붙은 것까지 이 장소의 것
const placeIds = computed(() => new Set([props.place.id, ...('merged_node_ids' in props.place ? props.place.merged_node_ids || [] : [])]))
const isLinkedHere = (message: RefinedTimelineEvent) => placeIds.value.has(message.node_event_id || '')
const linkedMessages = computed(() => messages.value.filter(isLinkedHere))
const otherMessages = computed(() => messages.value
  .filter(message => !isLinkedHere(message) && message.can_modify !== false)
  .map(message => ({
    label: [f.time(message.timestamp), message.custom_title || message.title, message.node_title ? `(${message.node_title})` : ''].filter(Boolean).join(' '),
    value: message.id
  })))

const loadMessages = async () => {
  try {
    const res = await $fetch<{ activities: RefinedTimelineEvent[] }>('/api/activities', {
      query: { type: 'messages', date: props.place.journal_date, sort: 'asc' }
    })
    messages.value = res.activities
  } catch (err) {
    notify.fromError(err, t('activity.placeContents.loadFailed'))
  } finally {
    isLoading.value = false
  }
}
onMounted(loadMessages)

const reload = async () => {
  await loadMessages()
  emit('changed')
}

const run = async (id: string, request: () => Promise<unknown>) => {
  busyId.value = id
  try {
    await request()
    return true
  } catch (err) {
    notify.fromError(err, t('activity.nodeLink.saveFailTitle'))
    return false
  } finally {
    busyId.value = null
  }
}

const linkMessage = async (message: RefinedTimelineEvent, placeId: string | null) => {
  if (await run(message.id, () => eventApi.linkNode(message.id, placeId))) await reload()
}
// 고른 값이 칸에 남지 않게, 붙이고 나면 고르기 칸을 새로 그림
const pickerKey = ref(0)
const attachMessage = async (id: unknown) => {
  const message = messages.value.find(item => item.id === id)
  if (message) await linkMessage(message, props.place.id)
  pickerKey.value++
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

const detachPhoto = async (photo: EventPhoto) => {
  const ok = await run(photo.id, () => $fetch(`/api/photos/${encodeURIComponent(photo.id)}`, { method: 'PATCH', body: { eventId: null } }))
  if (ok) onPhotoDeleted(photo.id)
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

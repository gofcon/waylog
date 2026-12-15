<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="closeModal"
    >
      <div class="w-full max-w-2xl bg-default border border-default rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <!-- 헤더 -->
        <div class="flex items-center justify-between px-5 py-4 border-b border-default">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-950 text-primary-700 dark:text-primary-400 flex items-center justify-center">
              <UIcon name="i-lucide-images" class="text-base" />
            </div>
            <div>
              <h3 class="font-bold text-sm text-highlighted">
                {{ $t('activity.photoModal.title') }}
              </h3>
              <p class="text-[11px] text-muted">
                {{ $t('activity.photoModal.subtitle') }}
              </p>
            </div>
          </div>

          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            size="sm"
            square
            class="text-muted hover:text-toned cursor-pointer"
            :aria-label="$t('activity.photoModal.close')"
            @click="closeModal"
          />
        </div>

        <!-- 본문 -->
        <div class="p-5 overflow-y-auto space-y-4 text-xs">
          <!-- 모드 전환 탭: 직접 업로드 vs R2 클라우드 사진 목록 -->
          <UTabs
            v-model="activeModalTab"
            :items="modalTabItems"
            :content="false"
            size="xs"
          />

          <ActivityCloudPhotoBrowser
            v-if="activeModalTab === 'cloud'"
            :events="events"
            :current-date="currentDate"
            @attached="emit('uploaded')"
          />

          <template v-else>
            <!-- 로컬 / Google Drive 지정 폴더 스캔 바 -->
            <div class="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-primary-50/70 dark:bg-primary-950/30 border border-primary-200/70 dark:border-primary-900">
              <div class="min-w-0">
                <GIconText
                  as="p"
                  icon="i-lucide-folder-search"
                  :truncate="false"
                  class="font-bold text-primary-800 dark:text-primary-200"
                >
                  {{ $t('activity.photoModal.folderTitle') }}
                </GIconText>
                <p class="text-[11px] text-primary-700/80 dark:text-primary-300/80 mt-0.5">
                  {{ $t('activity.photoModal.folderDesc', { date: currentDate || $t('activity.photoModal.allDates') }) }}
                </p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <UButton
                  size="xs"
                  color="primary"
                  variant="solid"
                  icon="i-lucide-scan-search"
                  :loading="isScanningFolder"
                  @click="scanConfiguredPhotoFolder"
                >
                  {{ $t('activity.photoModal.scanFolder') }}
                </UButton>
                <NuxtLink
                  to="/settings?tab=integrations"
                  class="text-[11px] px-2 py-1 rounded-lg border border-primary-300 dark:border-primary-800 text-primary-700 dark:text-primary-300 hover:bg-primary-100/70 dark:hover:bg-primary-900/50 transition-colors"
                  @click="closeModal"
                >
                  {{ $t('activity.photoModal.folderSettings') }}
                </NuxtLink>
              </div>
            </div>

            <div
              v-if="folderScanMessage"
              class="px-3 py-2 rounded-xl bg-elevated text-default text-[11px] font-medium"
            >
              {{ folderScanMessage }}
            </div>

            <!-- 드래그 앤 드롭 업로드 존 -->
            <div
              :class="[
                'border-2 border-dashed rounded-2xl p-6 text-center transition-all cursor-pointer',
                isDragging
                  ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30'
                  : 'border-accented hover:border-primary-400 bg-muted/60'
              ]"
              @dragover.prevent="isDragging = true"
              @dragleave.prevent="isDragging = false"
              @drop.prevent="handleDrop"
              @click="triggerPicker"
            >
              <input
                ref="fileInputRef"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif"
                class="hidden"
                @change="handleFileSelect"
              >
              <GLoading
                v-if="isUploading"
                class="py-1"
                :label="$t('activity.photoModal.uploadingText')"
                :ui="{ icon: 'text-primary-500', label: 'font-semibold text-default' }"
              />
              <template v-else>
                <UIcon
                  name="i-lucide-camera"
                  class="text-3xl mb-2 inline-block text-muted"
                />
                <p class="font-semibold text-default">
                  {{ $t('activity.photoModal.dropzoneText') }}
                </p>
              </template>
              <p class="text-[11px] text-muted mt-1">
                {{ $t('activity.photoModal.dropzoneHint') }} <strong class="font-mono">{{ currentDate || $t('activity.photoModal.exifDateAuto') }}</strong>
              </p>
            </div>

            <!-- 자동 매칭 첨부 성공 목록 -->
            <div v-if="attachedItems.length > 0" class="space-y-2">
              <GIconText
                as="h4"
                icon="i-lucide-check-circle-2"
                :truncate="false"
                class="font-bold text-primary-700 dark:text-primary-400"
              >
                {{ $t('activity.photoModal.attachedHeading', { count: attachedItems.length }) }}
              </GIconText>
              <div class="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                <div
                  v-for="item in attachedItems"
                  :key="item.photo.id"
                  class="flex items-center gap-3 p-2 rounded-xl bg-primary-50/60 dark:bg-primary-950/20 border border-primary-200/70 dark:border-primary-900"
                >
                  <NuxtImg
                    provider="none"
                    :src="item.photo.url"
                    :alt="item.fileName"
                    class="w-11 h-11 rounded-lg object-cover shrink-0 border border-default"
                  />
                  <div class="flex-1 min-w-0">
                    <GIconText
                      as="p"
                      icon="i-lucide-map-pin"
                      icon-class="text-primary-600 dark:text-primary-400"
                      class="font-semibold text-highlighted max-w-full"
                    >
                      {{ item.eventTitle }}
                    </GIconText>
                    <p class="text-[11px] text-muted truncate">
                      {{ item.fileName }} · {{ item.journalDate }}
                    </p>
                  </div>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-100 dark:bg-primary-900 text-primary-700 dark:text-primary-300 shrink-0">
                    {{ formatMatchBadge(item.matchReason, item.distanceMeters) }}
                  </span>
                </div>
              </div>
            </div>

            <!-- 미매칭 사진 -> 수동 장소 지정 첨부 -->
            <div v-if="unmatchedItems.length > 0" class="space-y-2">
              <GIconText
                as="h4"
                icon="i-lucide-alert-circle"
                :truncate="false"
                class="font-bold text-warning-700 dark:text-warning-300"
              >
                {{ $t('activity.photoModal.unmatchedHeading', { count: unmatchedItems.length }) }}
              </GIconText>
              <p class="text-[11px] text-muted">
                {{ $t('activity.photoModal.unmatchedDesc') }}
              </p>
              <div class="space-y-2 max-h-56 overflow-y-auto pr-1">
                <div
                  v-for="(item, idx) in unmatchedItems"
                  :key="item.fileName + idx"
                  class="p-2.5 rounded-xl bg-warning-50/50 dark:bg-warning-950/20 border border-warning-200/70 dark:border-warning-900 space-y-2"
                >
                  <div class="flex items-center gap-2.5">
                    <NuxtImg
                      v-if="item.previewUrl"
                      provider="none"
                      :src="item.previewUrl"
                      :alt="item.fileName"
                      class="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                    <div class="flex-1 min-w-0">
                      <p class="font-semibold text-highlighted truncate">
                        {{ item.fileName }}
                      </p>
                      <p class="text-[10px] text-muted truncate">
                        {{ item.reason }}
                      </p>
                    </div>
                  </div>

                  <div class="flex items-center gap-2">
                    <USelect
                      :model-value="item.selectedEventId || undefined"
                      :items="selectablePlaceItems"
                      :placeholder="$t('activity.photoModal.selectPlacePlaceholder')"
                      size="xs"
                      :ui="{ content: 'z-[60]' }"
                      class="flex-1 min-w-0 h-7"
                      @update:model-value="val => { item.selectedEventId = val ? String(val) : '' }"
                    />
                    <UButton
                      size="xs"
                      color="primary"
                      class="h-7"
                      :disabled="!item.selectedEventId"
                      :loading="item.isAssigning"
                      @click="assignManualPhoto(idx)"
                    >
                      {{ $t('activity.photoModal.attachButton') }}
                    </UButton>
                  </div>
                </div>
              </div>
            </div>

            <!-- 에러 목록 -->
            <div v-if="uploadErrors.length > 0" class="p-3 rounded-xl bg-error-50 dark:bg-error-950/30 border border-error-200 dark:border-error-900 space-y-1">
              <p class="font-bold text-error-700 dark:text-error-300">
                {{ $t('activity.photoModal.uploadExcludedHeading', { count: uploadErrors.length }) }}
              </p>
              <p v-for="err in uploadErrors" :key="err.fileName" class="text-[11px] text-error-500">
                • {{ err.fileName }}: {{ err.message }}
              </p>
            </div>
          </template>
        </div>

        <!-- 하단 버튼 -->
        <div class="px-5 py-3 border-t border-default flex items-center justify-end gap-2 bg-muted/70">
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            @click="closeModal"
          >
            {{ $t('activity.photoModal.close') }}
          </UButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { EventPhoto, RefinedTimelineEvent } from '#shared/types/domain'

interface AttachedResult {
  fileName: string
  eventId: string
  eventTitle: string
  journalDate: string
  matchReason: string
  distanceMeters: number | null
  photo: EventPhoto
}

interface UnmatchedResult {
  fileName: string
  file?: File
  previewUrl: string
  reason: string
  selectedEventId: string
  isAssigning: boolean
  presignedMeta?: {
    photoId?: string
    objectKey?: string
    mimeType?: string
    fileSize?: number
    lat?: number | null
    lng?: number | null
    takenAt?: string | null
  }
}

const props = defineProps<{
  isOpen: boolean
  currentDate: string
  events: RefinedTimelineEvent[]
}>()

const emit = defineEmits<{
  close: []
  uploaded: []
}>()

const { t } = useI18n()
const notify = useNotify()
const { uploadPhotos, completePresignedPhotoToEvent } = usePhotoUpload()

const fileInputRef = ref<HTMLInputElement | null>(null)
const activeModalTab = ref<'upload' | 'cloud'>('upload')
const modalTabItems = computed<{ value: 'upload' | 'cloud', label: string, icon: string }[]>(() => [
  { value: 'upload', label: t('activity.photoModal.tabUpload'), icon: 'i-lucide-upload' },
  { value: 'cloud', label: t('activity.photoModal.tabCloudR2'), icon: 'i-lucide-cloud' }
])
const isDragging = ref(false)
const isUploading = ref(false)
const isScanningFolder = ref(false)
const folderScanMessage = ref('')
const attachedItems = ref<AttachedResult[]>([])
const unmatchedItems = ref<UnmatchedResult[]>([])
const uploadErrors = ref<{ fileName: string, message: string }[]>([])

const scanConfiguredPhotoFolder = async () => {
  isScanningFolder.value = true
  folderScanMessage.value = ''
  try {
    const res = await $fetch<{
      success: boolean
      newlyLinkedCount: number
      linkedSamples?: {
        id: string
        fileName: string
        eventId: string
        eventTitle: string
        journalDate: string
        matchReason: string
        distanceMeters: number | null
        url: string
      }[]
      message: string
    }>('/api/photos/scan-folder', {
      method: 'POST',
      body: {
        date: props.currentDate || undefined
      }
    })

    folderScanMessage.value = res.message
    if (res.linkedSamples && res.linkedSamples.length > 0) {
      const mapped: AttachedResult[] = res.linkedSamples.map(s => ({
        fileName: s.fileName,
        eventId: s.eventId,
        eventTitle: s.eventTitle,
        journalDate: s.journalDate,
        matchReason: s.matchReason,
        distanceMeters: s.distanceMeters,
        photo: {
          id: s.id,
          event_id: s.eventId,
          journal_date: s.journalDate,
          url: s.url,
          original_name: s.fileName,
          mime_type: 'image/jpeg',
          storage_type: 'external_ref'
        }
      }))
      attachedItems.value = [...mapped, ...attachedItems.value]
      emit('uploaded')
      notify.success(t('activity.photoModal.folderLinkSuccessTitle'), res.message)
    } else {
      notify.success(t('activity.photoModal.folderScanSuccessTitle'), res.message)
    }
  } catch (err: unknown) {
    notify.error(
      t('activity.photoModal.folderScanFailTitle'),
      toErrorMessage(err, t('activity.photoModal.folderScanFailFallback'))
    )
  } finally {
    isScanningFolder.value = false
  }
}

const selectablePlaces = computed(() =>
  props.events.filter(e => !e.is_activity)
)

const selectablePlaceItems = computed(() =>
  selectablePlaces.value
    .filter(ev => Boolean(ev.id))
    .map(ev => ({
      label: `[${formatTime(ev.timestamp)}] ${ev.custom_title || ev.title} (${ev.journal_date})`,
      value: ev.id
    }))
)

const triggerPicker = () => {
  if (!isUploading.value) fileInputRef.value?.click()
}

const formatTime = (ts: string) => {
  if (!ts) return ''
  return ts.includes('T') ? ts.split('T')[1].substring(0, 5) : ts
}

const formatMatchBadge = (reason: string, dist: number | null) => {
  if (reason === 'gps_and_time') {
    return dist !== null
      ? t('activity.photoModal.matchGpsAndTimeDist', { dist })
      : t('activity.photoModal.matchGpsAndTime')
  }
  if (reason === 'gps_only') {
    return dist !== null
      ? t('activity.photoModal.matchGpsOnlyDist', { dist })
      : t('activity.photoModal.matchGpsOnly')
  }
  if (reason === 'time_only') return t('activity.photoModal.matchTimeOnly')
  return t('activity.photoModal.matchManual')
}

const processFiles = async (fileList: FileList | File[]) => {
  const files = Array.from(fileList).filter(f => f.type.startsWith('image/'))
  if (files.length === 0) return

  isUploading.value = true
  uploadErrors.value = []

  try {
    const fileMap = new Map<string, File>()
    for (const f of files) fileMap.set(f.name, f)

    const res = await uploadPhotos(files, {
      date: props.currentDate || undefined
    })

    if (res.attached?.length) {
      attachedItems.value = [...res.attached, ...attachedItems.value]
      emit('uploaded')
    }

    if (res.unmatched?.length) {
      const defaultEvId = selectablePlaces.value[0]?.id || ''
      for (const u of res.unmatched) {
        const rawFile = fileMap.get(u.fileName)
        unmatchedItems.value.push({
          fileName: u.fileName,
          file: rawFile,
          previewUrl: rawFile ? URL.createObjectURL(rawFile) : '',
          reason: u.reason,
          selectedEventId: defaultEvId,
          isAssigning: false,
          presignedMeta: u.objectKey
            ? {
                photoId: u.photoId,
                objectKey: u.objectKey,
                mimeType: u.mimeType,
                fileSize: u.fileSize,
                lat: u.lat,
                lng: u.lng,
                takenAt: u.takenAt
              }
            : undefined
        })
      }
    }

    if (res.errors?.length) {
      uploadErrors.value = res.errors
    }

    if (res.attachedCount > 0) {
      notify.success(t('activity.photoModal.autoAttachSuccessTitle'), res.message)
    }
  } catch (err: unknown) {
    notify.error(
      t('activity.photoModal.uploadFailTitle'),
      toErrorMessage(err, t('activity.photoModal.genericError'))
    )
  } finally {
    isUploading.value = false
  }
}

const handleFileSelect = (e: Event) => {
  const target = e.target as HTMLInputElement
  if (target.files && target.files.length > 0) {
    processFiles(target.files)
    target.value = ''
  }
}

const handleDrop = (e: DragEvent) => {
  isDragging.value = false
  if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
    processFiles(e.dataTransfer.files)
  }
}

const assignManualPhoto = async (idx: number) => {
  const item = unmatchedItems.value[idx]
  if (!item || !item.selectedEventId) return

  item.isAssigning = true
  try {
    let res
    if (item.presignedMeta?.objectKey) {
      res = await completePresignedPhotoToEvent(
        {
          fileName: item.fileName,
          reason: item.reason,
          ...item.presignedMeta
        },
        item.selectedEventId
      )
    } else if (item.file) {
      res = await uploadPhotos([item.file], { eventId: item.selectedEventId })
    } else {
      return
    }

    if (res.attached?.length) {
      attachedItems.value = [...res.attached, ...attachedItems.value]
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      unmatchedItems.value.splice(idx, 1)
      notify.success(t('activity.photoModal.manualAttachSuccessTitle'), res.message)
      emit('uploaded')
    }
  } catch (err: unknown) {
    notify.error(
      t('activity.photoModal.manualAttachFailTitle'),
      toErrorMessage(err, t('activity.photoModal.genericError'))
    )
  } finally {
    if (unmatchedItems.value[idx]) {
      unmatchedItems.value[idx].isAssigning = false
    }
  }
}

const closeModal = () => {
  for (const u of unmatchedItems.value) {
    if (u.previewUrl) URL.revokeObjectURL(u.previewUrl)
  }
  attachedItems.value = []
  unmatchedItems.value = []
  uploadErrors.value = []
  folderScanMessage.value = ''
  emit('close')
}
</script>

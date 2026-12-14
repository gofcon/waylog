<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="closeModal"
    >
      <div class="w-full max-w-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <!-- 헤더 -->
        <div class="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-xl bg-primary-50 dark:bg-primary-950 text-primary-700 dark:text-primary-400 flex items-center justify-center">
              <UIcon name="i-lucide-images" class="text-base" />
            </div>
            <div>
              <h3 class="font-bold text-sm text-zinc-800 dark:text-zinc-100">
                사진 위치 자동 매칭 업로드
              </h3>
              <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
                사진의 EXIF(GPS 위도·경도 + 촬영 시각)를 분석해 동일한 위치의 타임라인 장소에 자동으로 첨부합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            class="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
            @click="closeModal"
          >
            <UIcon name="i-lucide-x" class="text-base" />
          </button>
        </div>

        <!-- 본문 -->
        <div class="p-5 overflow-y-auto space-y-4 text-xs">
          <!-- 로컬 / Google Drive 지정 폴더 스캔 바 -->
          <div class="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-primary-50/70 dark:bg-primary-950/30 border border-primary-200/70 dark:border-primary-900">
            <div class="min-w-0">
              <p class="font-bold text-primary-800 dark:text-primary-200 flex items-center gap-1.5">
                <UIcon name="i-lucide-folder-search" class="text-sm shrink-0" />
                <span>로컬 / Google Drive 사진 폴더에서 자동 가져오기</span>
              </p>
              <p class="text-[11px] text-primary-700/80 dark:text-primary-300/80 mt-0.5">
                설정에 등록된 사진 폴더에서 <strong>{{ currentDate || '전체 날짜' }}</strong> 사진을 복사 없이 EXIF 매칭합니다.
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
                폴더 스캔
              </UButton>
              <NuxtLink
                to="/settings?tab=integrations"
                class="text-[11px] px-2 py-1 rounded-lg border border-primary-300 dark:border-primary-800 text-primary-700 dark:text-primary-300 hover:bg-primary-100/70 dark:hover:bg-primary-900/50 transition-colors"
                @click="closeModal"
              >
                폴더 설정
              </NuxtLink>
            </div>
          </div>

          <div
            v-if="folderScanMessage"
            class="px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-[11px] font-medium"
          >
            {{ folderScanMessage }}
          </div>

          <!-- 드래그 앤 드롭 업로드 존 -->
          <div
            :class="[
              'border-2 border-dashed rounded-2xl p-6 text-center transition-all cursor-pointer',
              isDragging
                ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30'
                : 'border-zinc-300 dark:border-zinc-700 hover:border-primary-400 bg-zinc-50/60 dark:bg-zinc-800/40'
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
            <UIcon
              :name="isUploading ? 'i-lucide-loader' : 'i-lucide-camera'"
              :class="['text-3xl mb-2 inline-block', isUploading ? 'animate-spin text-primary-500' : 'text-zinc-500 dark:text-zinc-400']"
            />
            <p class="font-semibold text-zinc-700 dark:text-zinc-200">
              {{ isUploading ? '사진 EXIF 분석 및 동일 위치 매칭 중...' : '여기에 사진을 드래그하거나 클릭하여 선택하세요 (최대 30장)' }}
            </p>
            <p class="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              JPG(EXIF GPS 포함 권장), PNG, WebP, GIF · 기준 날짜: <strong class="font-mono">{{ currentDate || 'EXIF 날짜 자동 감지' }}</strong>
            </p>
          </div>

          <!-- 자동 매칭 첨부 성공 목록 -->
          <div v-if="attachedItems.length > 0" class="space-y-2">
            <h4 class="font-bold text-primary-700 dark:text-primary-400 flex items-center gap-1.5">
              <UIcon name="i-lucide-check-circle-2" />
              동일 위치 자동 첨부 완료 ({{ attachedItems.length }}장)
            </h4>
            <div class="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              <div
                v-for="item in attachedItems"
                :key="item.photo.id"
                class="flex items-center gap-3 p-2 rounded-xl bg-primary-50/60 dark:bg-primary-950/20 border border-primary-200/70 dark:border-primary-900"
              >
                <img
                  :src="item.photo.url"
                  :alt="item.fileName"
                  class="w-11 h-11 rounded-lg object-cover shrink-0 border border-zinc-200 dark:border-zinc-700"
                >
                <div class="flex-1 min-w-0">
                  <p class="font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                    📍 {{ item.eventTitle }}
                  </p>
                  <p class="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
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
            <h4 class="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <UIcon name="i-lucide-alert-circle" />
              수동 위치 선택 필요 ({{ unmatchedItems.length }}장)
            </h4>
            <p class="text-[11px] text-zinc-500">
              EXIF GPS 정보가 없거나 반경 내 방문지가 없는 사진입니다. 아래에서 첨부할 장소를 직접 선택하세요.
            </p>
            <div class="space-y-2 max-h-56 overflow-y-auto pr-1">
              <div
                v-for="(item, idx) in unmatchedItems"
                :key="item.fileName + idx"
                class="p-2.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900 space-y-2"
              >
                <div class="flex items-center gap-2.5">
                  <img
                    v-if="item.previewUrl"
                    :src="item.previewUrl"
                    :alt="item.fileName"
                    class="w-10 h-10 rounded-lg object-cover shrink-0"
                  >
                  <div class="flex-1 min-w-0">
                    <p class="font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                      {{ item.fileName }}
                    </p>
                    <p class="text-[10px] text-zinc-500 truncate">
                      {{ item.reason }}
                    </p>
                  </div>
                </div>

                <div class="flex items-center gap-2">
                  <select
                    v-model="item.selectedEventId"
                    class="flex-1 h-7 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 text-[11px] text-zinc-700 dark:text-zinc-200 focus:outline-none"
                  >
                    <option value="">
                      첨부할 장소를 선택하세요...
                    </option>
                    <option v-for="ev in selectablePlaces" :key="ev.id" :value="ev.id">
                      [{{ formatTime(ev.timestamp) }}] {{ ev.custom_title || ev.title }} ({{ ev.journal_date }})
                    </option>
                  </select>
                  <UButton
                    size="xs"
                    color="primary"
                    class="h-7"
                    :disabled="!item.selectedEventId"
                    :loading="item.isAssigning"
                    @click="assignManualPhoto(idx)"
                  >
                    첨부
                  </UButton>
                </div>
              </div>
            </div>
          </div>

          <!-- 에러 목록 -->
          <div v-if="uploadErrors.length > 0" class="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 space-y-1">
            <p class="font-bold text-rose-700 dark:text-rose-300">
              업로드 제외 ({{ uploadErrors.length }}건)
            </p>
            <p v-for="err in uploadErrors" :key="err.fileName" class="text-[11px] text-rose-500">
              • {{ err.fileName }}: {{ err.message }}
            </p>
          </div>
        </div>

        <!-- 하단 버튼 -->
        <div class="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2 bg-zinc-50/70 dark:bg-zinc-900">
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            @click="closeModal"
          >
            닫기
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

const { notifySuccess, notifyError } = useAppFeedback()
const { uploadPhotos, completePresignedPhotoToEvent } = usePhotoUpload()

const fileInputRef = ref<HTMLInputElement | null>(null)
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
      notifySuccess('폴더 사진 자동 연결 완료', res.message)
    } else {
      notifySuccess('폴더 스캔 완료', res.message)
    }
  } catch (err: unknown) {
    notifyError('폴더 스캔 실패', getErrorMessage(err, '폴더 경로를 확인해주세요.'))
  } finally {
    isScanningFolder.value = false
  }
}

const selectablePlaces = computed(() =>
  props.events.filter(e => !e.is_activity)
)

const triggerPicker = () => {
  if (!isUploading.value) fileInputRef.value?.click()
}

const formatTime = (ts: string) => {
  if (!ts) return ''
  return ts.includes('T') ? ts.split('T')[1].substring(0, 5) : ts
}

const formatMatchBadge = (reason: string, dist: number | null) => {
  if (reason === 'gps_and_time') return dist !== null ? `GPS+시간 (${dist}m)` : 'GPS+시간'
  if (reason === 'gps_only') return dist !== null ? `GPS 일치 (${dist}m)` : 'GPS 일치'
  if (reason === 'time_only') return '촬영시각 일치'
  return '수동 지정'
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
      notifySuccess('사진 자동 첨부 완료', res.message)
    }
  } catch (err: unknown) {
    notifyError('사진 업로드 실패', getErrorMessage(err, '오류가 발생했습니다.'))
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
      notifySuccess('사진 첨부 완료', res.message)
      emit('uploaded')
    }
  } catch (err: unknown) {
    notifyError('수동 첨부 실패', getErrorMessage(err, '오류가 발생했습니다.'))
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

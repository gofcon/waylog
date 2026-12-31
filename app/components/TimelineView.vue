<template>
  <div class="flex flex-col h-full">
    <!-- 헤더 -->
    <GBlockSectionHeader
      :title="formattedDateString"
      icon="i-lucide-calendar"
      icon-class="text-primary-strong"
      class="shrink-0 pb-3 mb-3 border-b border-default"
      :ui="{ root: 'flex-nowrap gap-2', title: 'text-base leading-tight', actions: 'shrink-0' }"
      :actions="[{
        label: $t('diary.timeline.add'),
        icon: 'i-lucide-plus',
        size: 'xs',
        color: 'primary',
        onClick: () => { isAddModalOpen = true }
      }]"
    />

    <!-- 타임라인 컨텐츠 목록 -->
    <div class="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3 custom-scrollbar">
      <div v-if="topLevelEvents.length === 0" class="flex flex-col items-center justify-center py-12 text-center text-muted">
        <UIcon name="i-lucide-calendar-x" class="text-3xl mb-2 text-dimmed" />
        <p class="text-sm font-medium">
          {{ $t('diary.timeline.emptyTitle') }}
        </p>
        <p class="text-xs mt-1 text-muted max-w-[200px]">
          {{ $t('diary.timeline.emptyDesc') }}
        </p>
      </div>

      <div v-else class="relative pl-6 space-y-4 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-accented">
        <div v-for="ev in topLevelEvents" :key="ev.id" class="relative group">
          <!-- 타임라인 노드 점 & 노드 번호 (출발/도착: 사각형 번호 · 장소: 원형 번호 · 이동: 마름모 수단 아이콘, 색상: 개인 색상) -->
          <div
            v-if="ev.activity_node_number"
            :class="[
              'absolute -left-6 top-1 flex items-center justify-center text-[9px] font-mono font-bold text-white shadow-sm ring-4 ring-white dark:ring-neutral-950',
              getNodeColor(ev).shape === 'square'
                ? 'w-6 h-6 rounded-md'
                : 'w-6 h-6 rounded-full'
            ]"
            :style="{ backgroundColor: getNodeColor(ev).color }"
            :title="$t('diary.timeline.nodeTitle', { number: ev.activity_node_number, desc: getNodeColor(ev).desc })"
          >
            <span class="leading-none">
              {{ ev.activity_node_number }}
            </span>
          </div>
          <div
            v-else-if="ev.is_activity"
            class="absolute left-[-22px] top-1.5 w-5 h-5 rounded-sm rotate-45 flex items-center justify-center text-white shadow-sm ring-4 ring-white dark:ring-neutral-950"
            :style="{ backgroundColor: getNodeColor(ev).color }"
            :title="getNodeColor(ev).desc"
          >
            <UIcon :name="getNodeColor(ev).icon" class="-rotate-45 size-3" />
          </div>
          <div
            v-else
            :class="[
              'absolute -left-6 top-1 w-6 h-6 rounded-full flex items-center justify-center text-xs shadow-sm ring-4 ring-white dark:ring-neutral-950',
              getCategoryBadgeStyle(ev.category)
            ]"
            :title="getCategoryLabel(ev.category)"
          >
            <UIcon :name="getCategoryIcon(ev.category)" class="text-xs" />
          </div>

          <!-- 이벤트 본문 카드 -->
          <div
            class="bg-muted hover:bg-elevated/80 border border-default/80 rounded-xl p-3 transition-colors"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <!-- 출발·도착·체류시간 또는 이동 수단·시간 배지 (번호는 왼쪽 원, 기록자는 색으로 구분) -->
                  <GIconText
                    v-if="ev.activity_node_number || ev.is_activity"
                    :icon="getNodeColor(ev).icon"
                    icon-class="size-[11px]"
                    :truncate="false"
                    class="text-[10px] font-extrabold px-1.5 py-0.5 rounded border gap-1"
                    :style="{
                      color: getNodeColor(ev).color,
                      borderColor: getNodeColor(ev).color + '40',
                      backgroundColor: getNodeColor(ev).color + '15'
                    }"
                    :title="[getNodeColor(ev).desc, ev.user_name].filter(Boolean).join(' · ')"
                  >
                    {{ getNodeColor(ev).badgeText }}
                  </GIconText>

                  <span class="text-xs font-mono font-semibold text-muted">
                    {{ formatTime(ev.timestamp) }}
                  </span>
                  <!-- 분류 배지는 장소가 아닌 기록(메모·지출 등)에만 -->
                  <span
                    v-if="ev.category !== 'location'"
                    :class="['text-[10px] font-medium px-1.5 py-0.5 rounded border', getCategoryTagStyle(ev.category)]"
                  >
                    {{ getCategoryLabel(ev.category) }}
                  </span>
                  <span v-if="ev.amount" class="text-xs font-bold text-warning-700 dark:text-warning-300 ml-auto lg:ml-0">
                    {{ $t('diary.timeline.amountUnit', { amount: f.number(ev.amount) }) }}
                  </span>
                </div>

                <p class="text-sm font-semibold text-highlighted mt-1 truncate">
                  {{ ev.custom_title || ev.title }}
                </p>

                <!-- 장소의 상세 주소는 표시하지 않음 (메모 내용 등은 표시) -->
                <p v-if="ev.description && ev.category !== 'location'" class="text-xs text-muted mt-0.5 break-words line-clamp-2">
                  {{ ev.description }}
                </p>

                <!-- 이 장소에 연결된 메시지 · 카드내역 · 메모 -->
                <ul v-if="linkedByNode.get(ev.id)?.length" class="mt-2 space-y-1 border-l-2 border-default pl-2.5">
                  <li
                    v-for="linked in linkedByNode.get(ev.id)"
                    :key="linked.id"
                    class="group/linked flex items-center gap-1.5 text-xs min-w-0"
                  >
                    <UIcon :name="getMessageSourceIcon(linked)" class="size-3.5 shrink-0 text-muted" />
                    <!-- 긴 메시지는 한 줄 말줄임, 전체 내용은 툴팁 -->
                    <span
                      class="min-w-0 flex-1 truncate font-medium text-default"
                      :title="[linked.custom_title || linked.title, linked.description].filter(Boolean).join('\n')"
                    >{{ linked.custom_title || linked.title }}</span>
                    <span v-if="linked.amount" class="shrink-0 font-bold text-warning">
                      {{ $t('diary.timeline.amountUnit', { amount: f.number(linked.amount) }) }}
                    </span>
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      square
                      :icon="isAppRecord(linked) ? 'i-lucide-eye' : 'i-lucide-pencil'"
                      class="shrink-0 p-0.5 opacity-0 group-hover/linked:opacity-100 transition-opacity"
                      :title="$t(isAppRecord(linked) ? 'diary.timeline.viewTooltip' : 'diary.timeline.editTooltip')"
                      :aria-label="$t(isAppRecord(linked) ? 'diary.timeline.viewTooltip' : 'diary.timeline.editTooltip')"
                      @click="openEditModal(linked)"
                    />
                  </li>
                </ul>

                <!-- 첨부 사진 썸네일 스트립 -->
                <div v-if="ev.photos && ev.photos.length > 0" class="flex items-center gap-1.5 mt-2 overflow-x-auto pb-0.5">
                  <UButton
                    v-for="(photo, pIdx) in ev.photos.slice(0, 5)"
                    :key="photo.id"
                    color="neutral"
                    variant="ghost"
                    class="relative w-12 h-12 p-0 rounded-lg overflow-hidden border border-default hover:ring-2 hover:ring-primary-500 shrink-0 transition-all cursor-pointer"
                    :title="photo.caption || photo.original_name"
                    @click="openPhotoLightbox(ev, pIdx)"
                  >
                    <NuxtImg
                      provider="none"
                      :src="photo.url"
                      :alt="photo.original_name"
                      class="w-full h-full object-cover"
                      loading="lazy"
                    />
                    <span
                      v-if="pIdx === 4 && ev.photos.length > 5"
                      class="absolute inset-0 bg-black/60 text-white text-[10px] font-bold flex items-center justify-center"
                    >
                      +{{ ev.photos.length - 4 }}
                    </span>
                  </UButton>
                </div>
              </div>

              <!-- 카드 우측 액션 버튼들 (사진 첨부 / 수정 / 삭제) -->
              <div class="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <UButton
                  v-if="canUploadPhotos && ev.category === 'location'"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  square
                  icon="i-lucide-camera"
                  :loading="uploadingPhotoEventId === ev.id"
                  class="text-muted hover:text-primary-500 p-1 rounded hover:bg-primary-50 dark:hover:bg-primary-950/50 transition-colors cursor-pointer"
                  :title="$t('diary.timeline.attachPhotoTooltip')"
                  :aria-label="$t('diary.timeline.attachPhotoTooltip')"
                  @click="triggerPhotoAttach(ev)"
                />

                <UButton
                  v-if="isAppRecord(ev) || ev.can_modify !== false"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  square
                  :icon="isAppRecord(ev) ? 'i-lucide-eye' : 'i-lucide-pencil'"
                  class="text-muted hover:text-primary-500 p-1 rounded hover:bg-primary-50 dark:hover:bg-primary-950/50 transition-colors cursor-pointer"
                  :title="$t(isAppRecord(ev) ? 'diary.timeline.viewTooltip' : 'diary.timeline.editTooltip')"
                  :aria-label="$t(isAppRecord(ev) ? 'diary.timeline.viewTooltip' : 'diary.timeline.editTooltip')"
                  @click="openEditModal(ev)"
                />

                <UButton
                  v-if="isDeletable(ev)"
                  size="xs"
                  color="error"
                  variant="ghost"
                  square
                  icon="i-lucide-trash-2"
                  class="text-muted hover:text-error-500 p-1 rounded hover:bg-error-50 dark:hover:bg-error-950/50 transition-colors cursor-pointer"
                  :title="$t('diary.timeline.deleteTooltip')"
                  :aria-label="$t('diary.timeline.deleteTooltip')"
                  @click="deleteEvent(ev.id)"
                />
                <UButton
                  v-else
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  square
                  icon="i-lucide-undo-2"
                  class="text-muted p-1 cursor-pointer"
                  :title="$t('diary.timeline.removeTooltip')"
                  :aria-label="$t('diary.timeline.removeTooltip')"
                  @click="removeFromJournal(ev)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 이벤트 수동 추가 모달 -->
    <AddEventModal
      :is-open="isAddModalOpen"
      :current-date="currentDate"
      @close="isAddModalOpen = false"
      @added="$emit('refresh')"
    />

    <!-- 이벤트 편집 모달 -->
    <EditEventModal
      :is-open="isEditModalOpen"
      :event-data="editingEvent"
      @close="isEditModalOpen = false"
      @updated="$emit('refresh')"
      @changed="$emit('refresh')"
    />

    <!-- 사진 직접 첨부용 숨겨진 파일 입력 -->
    <input
      ref="photoFileInputRef"
      type="file"
      multiple
      accept="image/jpeg,image/png,image/webp,image/gif"
      class="hidden"
      @change="handlePhotoFilesSelected"
    >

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
import { isAppMessageSource, isVisitSource } from '#shared/utils/eventSources'
import dayjs from 'dayjs'
import 'dayjs/locale/ko'
import 'dayjs/locale/en'
import type { EventPhoto, TimelineEvent } from '#shared/types/domain'
import { getNodeColorInfo } from '~/utils/nodeColor'

const props = defineProps<{
  events: TimelineEvent[]
  currentDate: string
}>()

const { t, locale } = useI18n()
const { currentColor } = useActivityTheme()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()

const getNodeColor = (ev: TimelineEvent) => {
  return getNodeColorInfo(
    t,
    Boolean(ev.is_start),
    Boolean(ev.is_end),
    ev.duration_minutes,
    ev.is_activity,
    ev.activity_type,
    ev.distance_meters,
    currentColor.value,
    ev.owner_color
  )
}

const formattedDateString = computed(() => {
  return dayjs(props.currentDate).locale(locale.value).format(t('diary.timeline.dateFormat'))
})

const emit = defineEmits<{
  (e: 'refresh'): void
}>()

const isAddModalOpen = ref(false)
const isEditModalOpen = ref(false)
const editingEvent = ref<TimelineEvent | null>(null)

/** 앱의 기록(방문 · 메시지)은 내용을 고치지 않고 봄. 붙은 메시지 · 사진만 바로잡음 */
const isAppRecord = (ev: TimelineEvent) => isVisitSource(ev.source) || isAppMessageSource(ev.source)

const openEditModal = (ev: TimelineEvent) => {
  const host = props.events.find(place => place.id === ev.journal_node_id)
  editingEvent.value = {
    ...ev,
    journal_date: props.currentDate,
    node_title: host ? host.custom_title || host.title : ev.node_title,
    linked_items: (linkedByNode.value.get(ev.id) || []).map(linked => ({ ...linked, title: linked.custom_title || linked.title }))
  }
  isEditModalOpen.value = true
}

// 장소에 연결된 기록은 장소 카드 안에 모아 보여주고 목록에서는 뺌
const topLevelEvents = computed(() => props.events.filter(ev => !ev.journal_node_id))
const linkedByNode = computed(() => {
  const map = new Map<string, TimelineEvent[]>()
  for (const ev of props.events) {
    if (!ev.journal_node_id) continue
    const list = map.get(ev.journal_node_id) || []
    list.push(ev)
    map.set(ev.journal_node_id, list)
  }
  return map
})

const formatTime = (ts: string) => {
  if (!ts) return ''
  if (ts.includes('T')) {
    return ts.split('T')[1].substring(0, 5)
  }
  return dayjs(ts).format('HH:mm')
}

const getCategoryIcon = (category: string) => {
  switch (category) {
    case 'location':
      return 'i-lucide-map-pin'
    case 'expense':
      return 'i-lucide-credit-card'
    case 'meal':
      return 'i-lucide-utensils'
    case 'cafe':
      return 'i-lucide-coffee'
    case 'shopping':
      return 'i-lucide-shopping-bag'
    case 'transport':
      return 'i-lucide-car'
    case 'browse':
      return 'i-lucide-globe'
    case 'media':
      return 'i-lucide-music'
    default:
      return 'i-lucide-check-circle'
  }
}

const getCategoryBadgeStyle = (category: string) => {
  switch (category) {
    case 'location':
      return 'bg-primary text-white'
    case 'expense':
      return 'bg-warning-500 text-white'
    case 'meal':
      return 'bg-error-500 text-white'
    case 'cafe':
      return 'bg-warning-500 text-white'
    case 'shopping':
      return 'bg-gof-500 text-white'
    case 'transport':
      return 'bg-info-500 text-white'
    case 'browse':
      return 'bg-gof-500 text-white'
    default:
      return 'bg-gof-500 text-white'
  }
}

const getCategoryTagStyle = (category: string) => {
  switch (category) {
    case 'location':
      return 'bg-primary/10 text-primary-strong border-primary/30'
    case 'expense':
      return 'bg-warning-50 dark:bg-warning-950/40 text-warning-700 dark:text-warning-300 border-warning-200 dark:border-warning-800'
    case 'meal':
      return 'bg-error-50 dark:bg-error-950/40 text-error-700 dark:text-error-300 border-error-200 dark:border-error-800'
    case 'cafe':
      return 'bg-warning-50 dark:bg-warning-950/40 text-warning-700 dark:text-warning-300 border-warning-200 dark:border-warning-800'
    case 'shopping':
      return 'bg-gof-50 dark:bg-gof-900/40 text-gof-700 dark:text-gof-300 border-gof-200 dark:border-gof-700'
    case 'transport':
      return 'bg-info-50 dark:bg-info-950/40 text-info-700 dark:text-info-300 border-info-200 dark:border-info-800'
    case 'browse':
      return 'bg-gof-50 dark:bg-gof-900/40 text-gof-700 dark:text-gof-300 border-gof-200 dark:border-gof-700'
    default:
      return 'bg-elevated text-toned border-default'
  }
}

const getCategoryLabel = (category: string) => {
  switch (category) {
    case 'location':
      return t('diary.timeline.categories.location')
    case 'expense':
      return t('diary.timeline.categories.expense')
    case 'meal':
      return t('diary.timeline.categories.meal')
    case 'cafe':
      return t('diary.timeline.categories.cafe')
    case 'shopping':
      return t('diary.timeline.categories.shopping')
    case 'transport':
      return t('diary.timeline.categories.transport')
    case 'browse':
      return t('diary.timeline.categories.browse')
    case 'media':
      return t('diary.timeline.categories.media')
    case 'ai-claude':
      return 'Claude'
    case 'ai-chatgpt':
      return 'ChatGPT'
    case 'ai-gemini':
      return 'Gemini'
    default:
      return t('diary.timeline.categories.other')
  }
}

// 사진 직접 첨부 & 라이트박스
const photoFileInputRef = ref<HTMLInputElement | null>(null)
const photoTargetEvent = ref<TimelineEvent | null>(null)
const uploadingPhotoEventId = ref<string | null>(null)

const lightboxState = reactive<{
  isOpen: boolean
  photos: EventPhoto[]
  index: number
  placeTitle: string
}>({
  isOpen: false,
  photos: [],
  index: 0,
  placeTitle: ''
})

const triggerPhotoAttach = (ev: TimelineEvent) => {
  photoTargetEvent.value = ev
  photoFileInputRef.value?.click()
}

const { uploadPhotos } = usePhotoUpload()
// 저장소에 쓸 수 없으면(미등록 · 읽기 전용 키) 첨부 버튼을 숨김
const { canUpload: canUploadPhotos } = useUserStorage()

const handlePhotoFilesSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const files = input.files ? Array.from(input.files) : []
  const target = photoTargetEvent.value
  if (!files.length || !target) return

  uploadingPhotoEventId.value = target.id
  try {
    const res = await uploadPhotos(files, {
      eventId: target.id,
      date: target.journal_date || props.currentDate
    })
    notify.success(t('diary.timeline.toast.photoAttachSuccess'), res.message)
    emit('refresh')
  } catch (err: unknown) {
    notify.fromError(err, t('diary.timeline.toast.photoAttachFail'))
  } finally {
    uploadingPhotoEventId.value = null
    photoTargetEvent.value = null
    input.value = ''
  }
}

const openPhotoLightbox = (ev: TimelineEvent, idx: number) => {
  if (!ev.photos || ev.photos.length === 0) return
  lightboxState.photos = [...ev.photos]
  lightboxState.index = idx
  lightboxState.placeTitle = ev.custom_title || ev.title
  lightboxState.isOpen = true
}

const onPhotoDeleted = (photoId: string) => {
  lightboxState.photos = lightboxState.photos.filter(p => p.id !== photoId)
  emit('refresh')
}

const onPhotoCaptionUpdated = ({
  id,
  caption
}: {
  id: string
  caption: string
}) => {
  const target = lightboxState.photos.find(p => p.id === id)
  if (target) target.caption = caption
  emit('refresh')
}

// 실제 삭제는 본인이 직접 입력한 항목만, 나머지(방문·이동·가족 기록·자동 수집)는 '내 일기에서 빼기'
const isDeletable = (ev: TimelineEvent) => ev.can_modify !== false && ev.source === 'manual'

const removeFromJournal = async (ev: TimelineEvent) => {
  const ok = await confirm({
    title: t('diary.timeline.removeConfirmTitle'),
    description: t('diary.timeline.removeConfirmMessage', { name: ev.custom_title || ev.title }),
    confirmLabel: t('diary.timeline.removeConfirmLabel')
  })
  if (!ok) return
  try {
    await useEventApi().unapply([ev.id])
    notify.success(t('diary.timeline.toast.removeSuccessTitle'), t('diary.timeline.toast.removeSuccessDesc'))
    emit('refresh')
  } catch (err: unknown) {
    notify.fromError(err, t('diary.timeline.toast.removeFailTitle'))
  }
}

const deleteEvent = async (id: string) => {
  const ok = await confirm({
    title: t('diary.timeline.deleteConfirmTitle'),
    description: t('diary.timeline.deleteConfirmMessage'),
    confirmLabel: t('diary.timeline.deleteConfirmLabel'),
    destructive: true
  })
  if (!ok) return
  try {
    await $fetch(`/api/events/${id}`, { method: 'DELETE' })
    notify.success(t('diary.timeline.toast.deleteSuccessTitle'), t('diary.timeline.toast.deleteSuccessDesc'))
    emit('refresh')
  } catch (err: unknown) {
    notify.error(
      t('diary.timeline.toast.deleteFailTitle'),
      toErrorMessage(err, t('diary.timeline.toast.unknownError'))
    )
  }
}
</script>

<template>
  <!-- 기록 창. 장소: 이름 · 붙은 메시지 · 사진 / 그 밖: 수정 칸. 장소의 메시지는 같은 창에서 화면만 바뀜 -->
  <!-- v-if: 열 때 만들어야 먼저 열린 드로어보다 위에 놓임 -->
  <UModal
    v-if="isOpen && current"
    open
    :title="title"
    :fullscreen="!isDesktop"
    :ui="{ header: 'items-start', body: 'min-h-0 overscroll-contain', footer: 'justify-end' }"
    @update:open="value => { if (!value) close() }"
  >
    <template #header>
      <template v-if="current">
        <div v-if="openedMessage" class="flex-1 min-w-0 flex items-center gap-1">
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-arrow-left"
            class="min-w-0"
            :label="current.custom_title || current.title"
            :title="$t('activity.placeContents.back')"
            @click="leaveMessage"
          />
        </div>
        <ActivityPlaceHeader
          v-if="isPlace"
          v-show="!openedMessage"
          :key="current.id"
          :place="current"
        />
        <h2 v-else class="flex-1 min-w-0 font-semibold text-highlighted">
          {{ title }}
        </h2>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :aria-label="$t('diary.editModal.close')"
          @click="close"
        />
      </template>
    </template>

    <template #body>
      <template v-if="current">
        <!-- 메시지 화면에 다녀와도 장소 쪽 상태가 남도록 지우지 않고 숨김 -->
        <ActivityPlaceContents
          v-if="isPlace && !current.is_activity"
          v-show="!openedMessage"
          :key="current.id"
          ref="placeContents"
          :place="current"
          :readonly="current.can_modify === false"
          @changed="emit('changed')"
          @open-message="openMessage"
        />
        <ActivityEventForm
          v-if="formEvent"
          :key="formEvent.id"
          v-model:pending="isSaving"
          :form-id="formId"
          :event-data="formEvent"
          @saved="onSaved"
        />
      </template>
    </template>

    <template v-if="formEvent && formEvent.can_modify !== false" #footer>
      <UButton
        v-if="openedMessage"
        color="neutral"
        variant="ghost"
        icon="i-lucide-unlink"
        class="mr-auto"
        :label="$t('activity.placeContents.detach')"
        :loading="isDetaching"
        @click="detachMessage"
      />
      <UButton
        v-else
        color="neutral"
        variant="ghost"
        :label="$t('diary.editModal.cancel')"
        @click="close"
      />
      <UButton
        type="submit"
        :form="formId"
        icon="i-lucide-check"
        :label="$t('diary.editModal.save')"
        :loading="isSaving"
      />
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { isVisitSource, MESSAGE_SOURCES } from '#shared/utils/eventSources'
import type { ComponentPublicInstance } from 'vue'
import type { RefinedTimelineEvent, TimelineEvent } from '#shared/types/domain'

type EditableEvent = TimelineEvent | RefinedTimelineEvent

const props = defineProps<{
  isOpen: boolean
  eventData: EditableEvent | null
}>()

const emit = defineEmits<{
  (e: 'updated', updatedEvent?: RefinedTimelineEvent): void
  /** changed: 장소에 붙은 메시지 · 사진이 바뀜 (창은 열려 있음) */
  (e: 'close' | 'changed'): void
}>()

const { t } = useI18n()
const notify = useNotify()
const eventApi = useEventApi()
const { isDesktop } = useAppPanels()
const formId = useId()

const current = ref<EditableEvent | null>(null)
watch(() => props.eventData, (item) => {
  current.value = item ? { ...item } : null
}, { immediate: true })

const isPlace = computed(() => isVisitSource(current.value?.source) && current.value?.category === 'location')
const title = computed(() => {
  const item = current.value
  if (!item) return ''
  if (isPlace.value) return item.custom_title || item.title
  return (MESSAGE_SOURCES as readonly string[]).includes(String(item.source)) && !['location', 'browse'].includes(String(item.category))
    ? t('diary.editModal.messageTitle')
    : t('diary.editModal.title')
})

// ---------- 장소의 메시지: 같은 창에서 화면 전환 ----------
const placeContents = useTemplateRef<ComponentPublicInstance<unknown, { reload: () => Promise<void> }>>('placeContents')
const openedMessage = ref<RefinedTimelineEvent | null>(null)
/** 수정 칸에 띄울 기록 */
const formEvent = computed(() => openedMessage.value || (isPlace.value ? null : current.value))

// 메시지는 맨 위부터, 돌아오면 장소에서 보던 자리로
let placeScroll = 0
const scrollBody = () => (placeContents.value?.$el as HTMLElement | undefined)?.parentElement
watch(openedMessage, async (message) => {
  const body = scrollBody()
  if (message && body) placeScroll = body.scrollTop
  await nextTick()
  if (body) body.scrollTop = message ? 0 : placeScroll
}, { flush: 'pre' })

// 휴대폰의 뒤로 가기가 페이지가 아니라 메시지 화면만 닫게 방문 기록을 하나 쌓음
let hasHistoryEntry = false
const openMessage = (message: RefinedTimelineEvent) => {
  openedMessage.value = message
  if (hasHistoryEntry) return
  history.pushState({ ...history.state }, '')
  hasHistoryEntry = true
}
const leaveMessage = () => {
  openedMessage.value = null
  if (!hasHistoryEntry) return
  hasHistoryEntry = false
  history.back()
}
const onPopState = () => {
  if (!hasHistoryEntry) return
  hasHistoryEntry = false
  openedMessage.value = null
}
onMounted(() => window.addEventListener('popstate', onPopState))
onUnmounted(() => window.removeEventListener('popstate', onPopState))

const isDetaching = ref(false)
const detachMessage = async () => {
  if (!openedMessage.value) return
  isDetaching.value = true
  try {
    await eventApi.linkNode(openedMessage.value.id, null)
    leaveMessage()
    await placeContents.value?.reload()
  } catch (err) {
    notify.fromError(err, t('activity.nodeLink.saveFailTitle'))
  } finally {
    isDetaching.value = false
  }
}

// ---------- 저장 · 닫기 ----------
const isSaving = ref(false)
const close = () => {
  leaveMessage()
  emit('close')
}
const onSaved = async (event?: RefinedTimelineEvent) => {
  if (openedMessage.value) {
    leaveMessage()
    notify.success(t('activity.placeContents.messageSaved'))
    await placeContents.value?.reload()
    return
  }
  emit('updated', event)
  close()
}
</script>

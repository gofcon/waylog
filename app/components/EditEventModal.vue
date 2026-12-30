<template>
  <Teleport to="body">
    <div v-if="isOpen && eventData" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div class="bg-default border border-default rounded-2xl w-full max-w-md shadow-xl overflow-hidden transition-all duration-150">
        <div class="px-5 py-4 border-b border-default flex items-center justify-between bg-muted/50">
          <GIconText
            as="h3"
            icon="i-lucide-pencil"
            icon-class="text-primary"
            class="font-bold text-base gap-2"
          >
            {{ isMessage ? $t('diary.editModal.messageTitle') : isVisit ? $t('diary.editModal.placeTitle') : $t('diary.editModal.title') }}
          </GIconText>
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            size="sm"
            square
            icon="i-lucide-x"
            class="text-muted hover:text-toned rounded-lg cursor-pointer"
            :aria-label="$t('diary.editModal.close')"
            @click="close"
          />
        </div>

        <form class="p-5 space-y-4 text-sm max-h-[85vh] overflow-y-auto" @submit.prevent="submit">
          <UAlert
            v-if="isReadonly"
            color="neutral"
            variant="subtle"
            icon="i-lucide-lock"
            :description="$t('activity.readonly.tooltip')"
          />
          <!-- 앱에서 온 메시지: 내용은 앱의 것을 그대로 보여 주기만 함 -->
          <section v-if="isAppMessage" class="space-y-1.5">
            <p class="flex items-baseline justify-between gap-2 text-xs text-muted font-mono">
              <span>{{ eventData.journal_date }} {{ form.time }}</span>
              <span v-if="eventData.amount" class="font-bold text-default">
                {{ $t('activity.messageList.currencyAmount', { amount: f.number(Number(eventData.amount)) }) }}
              </span>
            </p>
            <p class="font-bold text-highlighted break-words">
              {{ eventData.title }}
            </p>
            <p v-if="eventData.description" class="text-toned whitespace-pre-line break-words max-h-64 overflow-y-auto">
              {{ eventData.description }}
            </p>
          </section>

          <!-- 1. 표시명 (사용자가 지정하는 화면/일기 표시 이름) -->
          <div v-if="!isAppMessage">
            <div class="flex items-center justify-between mb-1">
              <label class="block text-xs font-bold text-default">
                {{ $t('diary.editModal.displayNameLabel') }}
              </label>
              <span class="text-[10px] text-primary-strong font-semibold bg-primary/10 px-1.5 py-0.5 rounded border border-primary/30">
                {{ $t('diary.editModal.priorityBadge') }}
              </span>
            </div>
            <UInput
              v-model="form.custom_title"
              type="text"
              required
              :placeholder="form.title || $t('diary.editModal.displayNamePlaceholder')"
              class="w-full"
              :ui="{ base: 'font-semibold' }"
            />
            <p class="text-[11px] text-muted mt-1">
              {{ $t('diary.editModal.displayNameHint') }}
            </p>
          </div>

          <!-- 2. 수집 원본 장소명 / 제목 (참고용 및 백업) -->
          <div v-if="!isMessage">
            <label class="block text-xs font-semibold text-muted mb-1">
              {{ $t('diary.editModal.originalTitleLabel') }}
            </label>
            <UInput
              v-model="form.title"
              type="text"
              size="sm"
              :placeholder="$t('diary.editModal.originalTitlePlaceholder')"
              class="w-full"
            />
          </div>

          <!-- GPS 좌표 정보 배지 (좌표가 있는 경우) -->
          <div v-if="!isMessage && eventData.lat && eventData.lng" class="p-2 rounded-lg bg-muted border border-default/80 flex items-center justify-between gap-2 text-xs text-muted">
            <GIconText
              icon="i-lucide-map-pin"
              icon-class="text-primary text-sm"
              label-class="font-mono text-[11px]"
              :label="$t('diary.editModal.coordinates', { lat: Number(eventData.lat).toFixed(5), lng: Number(eventData.lng).toFixed(5) })"
            />
            <span class="text-[10px] text-muted shrink-0">{{ $t('diary.editModal.coordinatesHint') }}</span>
          </div>

          <!-- 3. 시간 -->
          <div v-if="!isAppMessage">
            <label class="block text-xs font-semibold text-toned mb-1">{{ $t('diary.editModal.timeLabel') }}</label>
            <UInput
              v-model="form.time"
              type="time"
              required
              class="w-full"
            />
          </div>

          <!-- 4. 금액 (금액이 있는 기록만) -->
          <div v-if="!isAppMessage && eventData.amount">
            <label class="block text-xs font-semibold text-toned mb-1">{{ $t('diary.editModal.amountLabel') }}</label>
            <UInput
              v-model.number="form.amount"
              type="number"
              :placeholder="$t('diary.editModal.amountPlaceholder')"
              class="w-full"
            />
          </div>

          <!-- 5. 상세 메모 / 주소 -->
          <div v-if="!isAppMessage">
            <label class="block text-xs font-semibold text-toned mb-1">
              {{ eventData.category === 'location' ? $t('diary.editModal.addressLabel') : $t('diary.editModal.memoLabel') }}
            </label>
            <UTextarea
              v-model="form.description"
              :rows="3"
              :placeholder="$t('diary.editModal.descriptionPlaceholder')"
              class="w-full"
            />
          </div>

          <USeparator v-if="isMessage && (isShareable || isNodeLinkable)" />

          <!-- 6. 조직 공유 (메모·지출 등 개인 항목만, 기본 비공유) -->
          <UFormField
            v-if="isShareable"
            :label="$t('diary.editModal.shareLabel')"
            :description="$t('diary.editModal.shareHint')"
            :ui="{ container: 'mt-1' }"
          >
            <USwitch v-model="form.is_shared" />
          </UFormField>

          <!-- 7. 방문 장소 연결 (메시지·카드내역·메모만, 같은 날 방문지) -->
          <UFormField
            v-if="isNodeLinkable"
            :label="$t('activity.nodeLink.fieldLabel')"
            :description="$t('activity.nodeLink.fieldHint')"
            :ui="{ container: 'mt-1' }"
          >
            <USelect
              v-model="form.node_event_id"
              :items="nodeOptions"
              :loading="isLoadingNodes"
              icon="i-lucide-map-pin"
              class="w-full"
            />
          </UFormField>

          <!-- 8. 이 장소의 메시지 · 사진 -->
          <template v-if="isVisit">
            <USeparator />
            <ActivityPlaceContents
              :key="eventData.id"
              :place="eventData"
              :readonly="isReadonly"
              @changed="emit('changed')"
            />
          </template>

          <!-- 하단 액션 버튼 -->
          <div class="flex items-center justify-end gap-2 pt-3 border-t border-default">
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              @click="close"
            >
              {{ $t('diary.editModal.cancel') }}
            </UButton>
            <UButton
              type="submit"
              color="primary"
              icon="i-lucide-check"
              :loading="isSubmitting"
              :disabled="isReadonly"
            >
              {{ $t('diary.editModal.save') }}
            </UButton>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { isAppMessageSource, isVisitSource, MESSAGE_SOURCES, VISIT_SOURCES } from '#shared/utils/eventSources'
import dayjs from 'dayjs'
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
const f = useFormat()
const isSubmitting = ref(false)

// USelect 는 빈 값을 고를 수 없어 '연결 안 함'을 별도 값으로 표시
const NO_NODE = '__none__'

const form = reactive({
  custom_title: '',
  title: '',
  description: '',
  time: '12:00',
  amount: null as number | null,
  is_shared: false,
  node_event_id: NO_NODE
})

// 방문 기록은 항상 조직 공유, 웹기록(chrome)은 공유 불가
const NON_SHAREABLE_SOURCES: readonly string[] = [...VISIT_SOURCES, 'chrome']
// 다른 구성원의 기록은 보기만 (서버도 403 으로 거부)
const isReadonly = computed(() => props.eventData?.can_modify === false)
const isShareable = computed(() => !isReadonly.value && !NON_SHAREABLE_SOURCES.includes(String(props.eventData?.source || '')))
const isMessage = computed(() =>
  (MESSAGE_SOURCES as readonly string[]).includes(String(props.eventData?.source || ''))
  && !['location', 'browse'].includes(String(props.eventData?.category || ''))
)
const isAppMessage = computed(() => isMessage.value && isAppMessageSource(props.eventData?.source))
const isVisit = computed(() =>
  isVisitSource(props.eventData?.source) && props.eventData?.category === 'location' && !props.eventData?.is_activity
)
const isNodeLinkable = computed(() => isMessage.value && !isReadonly.value)

// 같은 날 방문 장소 목록 (이동·경로 노드 제외)
const eventApi = useEventApi()
type DayNode = RefinedTimelineEvent & { order: number }
const dayNodes = ref<DayNode[]>([])
const isLoadingNodes = ref(false)
const initialNodeId = ref(NO_NODE)
const nodeOptions = computed(() => {
  const options = [
    { label: t('activity.nodeLink.none'), value: NO_NODE },
    ...dayNodes.value.map(node => ({
      // 장소 목록의 번호 · 도착 시각 · 장소 이름 · 체류 시간 (사람이 알아볼 수 있는 정보)
      label: t('activity.nodeLink.optionLabel', {
        order: node.order,
        time: dayjs(node.timestamp).format('HH:mm'),
        name: node.custom_title || node.display_title || node.title,
        minutes: node.duration_minutes || 0
      }),
      value: node.id
    }))
  ]
  // 목록에 없는 장소(숨김 처리 등)에 연결돼 있으면 이름으로라도 표시
  if (form.node_event_id !== NO_NODE && !options.some(option => option.value === form.node_event_id)) {
    options.push({ label: props.eventData?.node_title || t('activity.nodeLink.unknownPlace'), value: form.node_event_id })
  }
  return options
})

watch(() => [props.isOpen, props.eventData?.id] as const, async ([open]) => {
  dayNodes.value = []
  if (!open || !isNodeLinkable.value || !props.eventData?.journal_date) return
  isLoadingNodes.value = true
  try {
    const res = await $fetch<{ activities: RefinedTimelineEvent[] }>('/api/activities', {
      query: { type: 'timeline', date: props.eventData.journal_date, sort: 'asc' }
    })
    // 번호는 장소 목록과 같게 (그날 방문지 시간순), 선택지는 기록 주인의 방문지만
    const owner = props.eventData.user_id || null
    dayNodes.value = res.activities
      .filter(node => !node.is_activity && !node.is_path)
      .map((node, index) => ({ ...node, order: index + 1 }))
      .filter(node => (node.user_id || null) === owner)

    // 연결된 원본 노드가 장소 목록에서 다른 노드에 병합됐으면 그 노드로 표시
    const linkedId = form.node_event_id
    if (linkedId !== NO_NODE && !dayNodes.value.some(node => node.id === linkedId)) {
      const host = dayNodes.value.find(node => node.merged_node_ids?.includes(linkedId))
      if (host) {
        form.node_event_id = host.id
        initialNodeId.value = host.id
      }
    }
  } catch {
    dayNodes.value = []
  } finally {
    isLoadingNodes.value = false
  }
}, { immediate: true })

watch(() => props.eventData, (newVal) => {
  if (newVal) {
    form.custom_title = newVal.custom_title || newVal.title || ''
    form.title = newVal.title || ''
    form.description = newVal.description || ''
    form.amount = newVal.amount || null
    form.is_shared = Number(newVal.is_shared) === 1
    form.node_event_id = newVal.node_event_id || NO_NODE
    initialNodeId.value = form.node_event_id

    if (newVal.timestamp) {
      if (newVal.timestamp.includes('T')) {
        form.time = newVal.timestamp.split('T')[1].substring(0, 5)
      } else {
        form.time = dayjs(newVal.timestamp).format('HH:mm')
      }
    } else {
      form.time = '12:00'
    }
  }
}, { immediate: true })

const notify = useNotify()

const close = () => {
  emit('close')
}

const submit = async () => {
  if (!props.eventData || isReadonly.value) return
  isSubmitting.value = true
  try {
    const journalDate = props.eventData.journal_date || dayjs().format('YYYY-MM-DD')
    const newTimestamp = `${journalDate}T${form.time}:00`

    const res = await $fetch<{ success: boolean, event?: RefinedTimelineEvent, message: string }>(`/api/events/${props.eventData.id}`, {
      method: 'PUT',
      body: {
        ...(isAppMessage.value
          ? {}
          : {
              custom_title: form.custom_title,
              title: form.title,
              description: form.description,
              timestamp: newTimestamp,
              amount: form.amount
            }),
        ...(isShareable.value ? { is_shared: form.is_shared } : {})
      }
    })

    // 장소 연결을 바꿨을 때만 저장 (직접 정한 연결은 앱의 연결이 덮어쓰지 않음)
    if (isNodeLinkable.value && form.node_event_id !== initialNodeId.value) {
      try {
        await eventApi.linkNode(props.eventData.id, form.node_event_id === NO_NODE ? null : form.node_event_id)
      } catch (linkErr: unknown) {
        notify.fromError(linkErr, t('activity.nodeLink.saveFailTitle'))
      }
    }

    emit('updated', res.event)
    close()
  } catch (err: unknown) {
    notify.error(t('diary.editModal.toast.failTitle'), toErrorMessage(err, t('diary.editModal.toast.unknownError')))
  } finally {
    isSubmitting.value = false
  }
}
</script>

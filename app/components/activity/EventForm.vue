<template>
  <!-- 메시지 · 지출 · 웹기록 등 장소가 아닌 기록의 수정 칸 (저장 버튼은 창 아래에) -->
  <form :id="formId" class="space-y-4 text-sm" @submit.prevent="submit">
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
      <p v-if="eventData.description" class="text-toned whitespace-pre-line break-words">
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
        :placeholder="eventData.title || $t('diary.editModal.displayNamePlaceholder')"
        class="w-full"
        :ui="{ base: 'font-semibold' }"
      />
      <p class="text-[11px] text-muted mt-1">
        {{ $t('diary.editModal.displayNameHint') }}
      </p>
    </div>

    <!-- 2. 시간 -->
    <div v-if="!isAppMessage">
      <label class="block text-xs font-semibold text-toned mb-1">{{ $t('diary.editModal.timeLabel') }}</label>
      <UInput
        v-model="form.time"
        type="time"
        required
        class="w-full"
      />
    </div>

    <!-- 3. 금액 (금액이 있는 기록만) -->
    <div v-if="!isAppMessage && eventData.amount">
      <label class="block text-xs font-semibold text-toned mb-1">{{ $t('diary.editModal.amountLabel') }}</label>
      <UInput
        v-model.number="form.amount"
        type="number"
        :placeholder="$t('diary.editModal.amountPlaceholder')"
        class="w-full"
      />
    </div>

    <!-- 4. 상세 메모 / 주소 -->
    <div v-if="!isAppMessage">
      <label class="block text-xs font-semibold text-toned mb-1">
        {{ $t('diary.editModal.memoLabel') }}
      </label>
      <UTextarea
        v-model="form.description"
        :rows="3"
        :placeholder="$t('diary.editModal.descriptionPlaceholder')"
        class="w-full"
      />
    </div>

    <USeparator v-if="isMessage && (isShareable || isNodeLinkable)" />

    <!-- 5. 조직 공유 (메모·지출 등 개인 항목만, 기본 비공유) -->
    <UFormField
      v-if="isShareable"
      :label="$t('diary.editModal.shareLabel')"
      :description="$t('diary.editModal.shareHint')"
      :ui="{ container: 'mt-1' }"
    >
      <USwitch v-model="form.is_shared" />
    </UFormField>

    <!-- 6. 방문 장소 연결 (메시지·카드내역·메모만, 같은 날 방문지) -->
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
  </form>
</template>

<script setup lang="ts">
import { isAppMessageSource, MESSAGE_SOURCES, VISIT_SOURCES } from '#shared/utils/eventSources'
import dayjs from 'dayjs'
import type { RefinedTimelineEvent, TimelineEvent } from '#shared/types/domain'

const props = defineProps<{
  eventData: TimelineEvent | RefinedTimelineEvent
  /** 창 아래 저장 버튼이 가리킬 form 의 id */
  formId: string
}>()
const pending = defineModel<boolean>('pending', { default: false })
const emit = defineEmits<{ saved: [updatedEvent?: RefinedTimelineEvent] }>()

const { t } = useI18n()
const f = useFormat()

// USelect 는 빈 값을 고를 수 없어 '연결 안 함'을 별도 값으로 표시
const NO_NODE = '__none__'

const form = reactive({
  custom_title: '',
  description: '',
  time: '12:00',
  amount: null as number | null,
  is_shared: false,
  node_event_id: NO_NODE
})

// 방문 기록은 항상 조직 공유, 웹기록(chrome)은 공유 불가
const NON_SHAREABLE_SOURCES: readonly string[] = [...VISIT_SOURCES, 'chrome']
// 다른 구성원의 기록은 보기만 (서버도 403 으로 거부)
const isReadonly = computed(() => props.eventData.can_modify === false)
const isShareable = computed(() => !isReadonly.value && !NON_SHAREABLE_SOURCES.includes(String(props.eventData.source || '')))
const isMessage = computed(() =>
  (MESSAGE_SOURCES as readonly string[]).includes(String(props.eventData.source || ''))
  && !['location', 'browse'].includes(String(props.eventData.category || ''))
)
const isAppMessage = computed(() => isMessage.value && isAppMessageSource(props.eventData.source))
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
    options.push({ label: props.eventData.node_title || t('activity.nodeLink.unknownPlace'), value: form.node_event_id })
  }
  return options
})

watch(() => props.eventData.id, async () => {
  dayNodes.value = []
  if (!isNodeLinkable.value || !props.eventData.journal_date) return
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

watch(() => props.eventData, (item) => {
  form.custom_title = item.custom_title || item.title || ''
  form.description = item.description || ''
  form.amount = item.amount || null
  form.is_shared = Number(item.is_shared) === 1
  form.node_event_id = item.node_event_id || NO_NODE
  initialNodeId.value = form.node_event_id
  form.time = item.timestamp?.includes('T')
    ? item.timestamp.split('T')[1]!.slice(0, 5)
    : item.timestamp ? dayjs(item.timestamp).format('HH:mm') : '12:00'
}, { immediate: true })

const notify = useNotify()

const submit = async () => {
  if (isReadonly.value) return
  pending.value = true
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

    emit('saved', res.event)
  } catch (err: unknown) {
    notify.error(t('diary.editModal.toast.failTitle'), toErrorMessage(err, t('diary.editModal.toast.unknownError')))
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="isOpen && eventData" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden transition-all duration-150">
        <div class="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-800/40">
          <h3 class="font-bold text-base flex items-center gap-2">
            <UIcon name="i-lucide-pencil" class="text-primary-500" />
            활동 정보 수정
          </h3>
          <button class="text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1 rounded-lg" @click="close">
            <UIcon name="i-lucide-x" class="text-lg" />
          </button>
        </div>

        <form class="p-5 space-y-4 text-sm max-h-[85vh] overflow-y-auto" @submit.prevent="submit">
          <!-- 1. 표시명 (사용자가 지정하는 화면/일기 표시 이름) -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="block text-xs font-bold text-zinc-700 dark:text-zinc-200">
                표시명 (화면 및 일기 표출 이름) *
              </label>
              <span class="text-[10px] text-primary-700 dark:text-primary-400 font-semibold bg-primary-50 dark:bg-primary-950/60 px-1.5 py-0.5 rounded border border-primary-200 dark:border-primary-800">
                우선 표시
              </span>
            </div>
            <input
              v-model="form.custom_title"
              type="text"
              required
              :placeholder="form.title || '표시할 장소명 또는 활동 이름을 입력하세요'"
              class="w-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-primary-500 focus:outline-none shadow-2xs"
            >
            <p class="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              * 타임라인 노드 및 일기 본문에 이 이름이 표시됩니다.
            </p>
          </div>

          <!-- 2. 수집 원본 장소명 / 제목 (참고용 및 백업) -->
          <div>
            <label class="block text-xs font-semibold text-zinc-500 mb-1">
              수집 원본 장소명 (API/기록 원본)
            </label>
            <input
              v-model="form.title"
              type="text"
              placeholder="수집 원본 장소명"
              class="w-full bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-600 dark:text-zinc-400 focus:ring-1 focus:ring-zinc-400 focus:outline-none"
            >
          </div>

          <!-- GPS 좌표 정보 배지 (좌표가 있는 경우) -->
          <div v-if="eventData.lat && eventData.lng" class="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-700/60 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <div class="flex items-center gap-1.5">
              <UIcon name="i-lucide-map-pin" class="text-primary-500 text-sm" />
              <span class="font-mono text-[11px]">좌표: {{ Number(eventData.lat).toFixed(5) }}, {{ Number(eventData.lng).toFixed(5) }}</span>
            </div>
            <span class="text-[10px] text-zinc-500 dark:text-zinc-400">* 지도의 마커를 드래그하여 좌표 변경 가능</span>
          </div>

          <!-- 3. 시간 -->
          <div>
            <label class="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1">시간</label>
            <input
              v-model="form.time"
              type="time"
              required
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none"
            >
          </div>

          <!-- 4. 카테고리 선택 -->
          <div>
            <label class="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1">카테고리</label>
            <div class="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              <button
                v-for="cat in categories"
                :key="cat.id"
                type="button"
                :class="[
                  'flex flex-col items-center justify-center p-2 rounded-xl border text-xs font-medium transition-all cursor-pointer',
                  form.category === cat.id
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/50 text-primary-700 dark:text-primary-400 font-bold shadow-2xs'
                    : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 text-zinc-600 dark:text-zinc-300 hover:border-zinc-300'
                ]"
                @click="form.category = cat.id"
              >
                <UIcon :name="cat.icon" class="text-base mb-1" />
                {{ cat.label }}
              </button>
            </div>
          </div>

          <!-- 5. 금액 (지출/식사일 때 표시) -->
          <div v-if="form.category === 'expense' || form.category === 'meal'">
            <label class="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1">금액 (원)</label>
            <input
              v-model.number="form.amount"
              type="number"
              placeholder="예: 15000"
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none"
            >
          </div>

          <!-- 6. 상세 메모 / 주소 -->
          <div>
            <label class="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
              {{ form.category === 'location' ? '도로명 주소 / 상세 위치' : '상세 메모 / URL' }}
            </label>
            <textarea
              v-model="form.description"
              rows="2"
              placeholder="상세 설명이나 주소를 입력하세요."
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none resize-none"
            />
          </div>

          <!-- 하단 액션 버튼 -->
          <div class="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              @click="close"
            >
              취소
            </UButton>
            <UButton
              type="submit"
              color="primary"
              icon="i-lucide-check"
              :loading="isSubmitting"
            >
              저장 완료
            </UButton>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { RefinedTimelineEvent, TimelineEvent } from '#shared/types/domain'

type EditableEvent = TimelineEvent | RefinedTimelineEvent

const props = defineProps<{
  isOpen: boolean
  eventData: EditableEvent | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'updated', updatedEvent?: RefinedTimelineEvent): void
}>()

const isSubmitting = ref(false)

const categories = [
  { id: 'location', label: '장소', icon: 'i-lucide-map-pin' },
  { id: 'expense', label: '지출', icon: 'i-lucide-credit-card' },
  { id: 'meal', label: '식사', icon: 'i-lucide-utensils' },
  { id: 'browse', label: '웹', icon: 'i-lucide-globe' },
  { id: 'media', label: '미디어', icon: 'i-lucide-music' },
  { id: 'custom', label: '기타', icon: 'i-lucide-check-circle' }
]

const form = reactive({
  custom_title: '',
  title: '',
  description: '',
  category: 'custom',
  time: '12:00',
  amount: null as number | null
})

watch(() => props.eventData, (newVal) => {
  if (newVal) {
    form.custom_title = newVal.custom_title || newVal.title || ''
    form.title = newVal.title || ''
    form.description = newVal.description || ''
    form.category = newVal.category || 'custom'
    form.amount = newVal.amount !== undefined ? newVal.amount : null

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

const { notifyError } = useAppFeedback()

const close = () => {
  emit('close')
}

const submit = async () => {
  if (!props.eventData) return
  isSubmitting.value = true
  try {
    const journalDate = props.eventData.journal_date || dayjs().format('YYYY-MM-DD')
    const newTimestamp = `${journalDate}T${form.time}:00`

    const res = await $fetch<{ success: boolean, event?: RefinedTimelineEvent, message: string }>(`/api/events/${props.eventData.id}`, {
      method: 'PUT',
      body: {
        custom_title: form.custom_title,
        title: form.title,
        description: form.description,
        category: form.category,
        timestamp: newTimestamp,
        amount: form.amount
      }
    })

    emit('updated', res.event)
    close()
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '알 수 없는 오류'
    notifyError('이벤트 수정 실패', msg)
  } finally {
    isSubmitting.value = false
  }
}
</script>

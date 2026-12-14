<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-md shadow-xl overflow-hidden transition-all duration-150">
        <div class="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <h3 class="font-bold text-base flex items-center gap-2">
            <UIcon name="i-lucide-plus-circle" class="text-primary-500" />
            타임라인 이벤트 추가
          </h3>
          <button class="text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200" @click="close">
            <UIcon name="i-lucide-x" class="text-lg" />
          </button>
        </div>

        <form class="p-5 space-y-4 text-sm" @submit.prevent="submit">
          <!-- 카테고리 선택 -->
          <div>
            <label class="block text-xs font-semibold text-zinc-500 uppercase mb-1">카테고리</label>
            <div class="grid grid-cols-4 gap-2">
              <button
                v-for="cat in categories"
                :key="cat.id"
                type="button"
                :class="[
                  'flex flex-col items-center justify-center p-2 rounded-xl border text-xs font-medium transition-all',
                  form.category === cat.id
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/50 text-primary-700 dark:text-primary-400 font-bold'
                    : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 text-zinc-600 dark:text-zinc-300 hover:border-zinc-300'
                ]"
                @click="form.category = cat.id"
              >
                <UIcon :name="cat.icon" class="text-base mb-1" />
                {{ cat.label }}
              </button>
            </div>
          </div>

          <!-- 시간 -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-zinc-500 uppercase mb-1">시간</label>
              <input
                v-model="form.time"
                type="time"
                required
                class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none"
              >
            </div>
            <div>
              <label class="block text-xs font-semibold text-zinc-500 uppercase mb-1">출처</label>
              <select
                v-model="form.source"
                class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none"
              >
                <option value="manual">
                  수동 입력
                </option>
                <option value="card">
                  카드 결제
                </option>
                <option value="timeline">
                  위치/지도
                </option>
                <option value="chrome">
                  웹 기록
                </option>
              </select>
            </div>
          </div>

          <!-- 제목 / 장소 / 상품명 -->
          <div>
            <label class="block text-xs font-semibold text-zinc-500 uppercase mb-1">
              {{ form.category === 'location' ? '방문 장소명' : (form.category === 'expense' || form.category === 'meal' ? '결제처 / 품목' : '내용 제목') }}
            </label>
            <input
              v-model="form.title"
              type="text"
              required
              :placeholder="form.category === 'location' ? '예: 스타벅스 강남역점' : '예: 점심 식사, 책 구매'"
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none"
            >
          </div>

          <!-- 금액 (지출/식사일 때 표시) -->
          <div v-if="form.category === 'expense' || form.category === 'meal'">
            <label class="block text-xs font-semibold text-zinc-500 uppercase mb-1">금액 (원)</label>
            <input
              v-model.number="form.amount"
              type="number"
              placeholder="예: 15000"
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none"
            >
          </div>

          <!-- 상세 메모 / 설명 -->
          <div>
            <label class="block text-xs font-semibold text-zinc-500 uppercase mb-1">메모 (선택사항)</label>
            <textarea
              v-model="form.description"
              rows="2"
              placeholder="상세 설명이나 느낌을 적어보세요."
              class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none resize-none"
            />
          </div>

          <!-- 버튼 -->
          <div class="flex items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              @click="close"
            >
              취소
            </UButton>
            <UButton type="submit" color="primary" :loading="isSubmitting">
              추가하기
            </UButton>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
const props = defineProps<{
  isOpen: boolean
  currentDate: string
}>()

const emit = defineEmits<{
  close: []
  added: []
}>()

const isSubmitting = ref(false)

const categories = [
  { id: 'location', label: '장소', icon: 'i-lucide-map-pin' },
  { id: 'expense', label: '지출', icon: 'i-lucide-credit-card' },
  { id: 'meal', label: '식사', icon: 'i-lucide-utensils' },
  { id: 'browse', label: '웹/작업', icon: 'i-lucide-globe' }
]

const form = reactive({
  category: 'location',
  source: 'manual',
  time: '12:00',
  title: '',
  amount: null as number | null,
  description: ''
})

watch(() => props.isOpen, (open) => {
  if (open) {
    const now = new Date()
    const hours = String(now.getHours()).padStart(2, '0')
    const minutes = String(now.getMinutes()).padStart(2, '0')
    form.time = `${hours}:${minutes}`
    form.title = ''
    form.amount = null
    form.description = ''
  }
})

const { notifySuccess, notifyError } = useAppFeedback()

const close = () => {
  emit('close')
}

const submit = async () => {
  if (!form.title) return
  isSubmitting.value = true

  try {
    const timestamp = `${props.currentDate}T${form.time}:00`
    await $fetch('/api/events', {
      method: 'POST',
      body: {
        journal_date: props.currentDate,
        timestamp,
        source: form.source,
        category: form.category,
        title: form.title,
        amount: form.amount,
        description: form.description
      }
    })

    notifySuccess('이벤트 추가 완료', `"${form.title}" 항목이 타임라인에 등록되었습니다.`)
    emit('added')
    close()
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '알 수 없는 오류'
    notifyError('이벤트 추가 실패', msg)
  } finally {
    isSubmitting.value = false
  }
}
</script>

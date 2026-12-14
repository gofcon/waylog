<template>
  <Teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div class="bg-default border border-default rounded-2xl w-full max-w-md shadow-xl overflow-hidden transition-all duration-150">
        <div class="px-5 py-4 border-b border-default flex items-center justify-between">
          <GIconText
            as="h3"
            icon="i-lucide-plus-circle"
            icon-class="text-primary-500"
            class="font-bold text-base gap-2"
          >
            {{ $t('diary.addModal.title') }}
          </GIconText>
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            size="sm"
            square
            icon="i-lucide-x"
            class="text-muted hover:text-toned cursor-pointer"
            :aria-label="$t('diary.addModal.close')"
            @click="close"
          />
        </div>

        <form class="p-5 space-y-4 text-sm" @submit.prevent="submit">
          <!-- 카테고리 선택 -->
          <div>
            <label class="block text-xs font-semibold text-muted uppercase mb-1">{{ $t('diary.addModal.categoryLabel') }}</label>
            <div class="grid grid-cols-4 gap-2">
              <UButton
                v-for="cat in categories"
                :key="cat.id"
                type="button"
                color="neutral"
                variant="ghost"
                :class="[
                  'flex flex-col items-center justify-center gap-0 p-2 rounded-xl border text-xs font-medium transition-all cursor-pointer',
                  form.category === cat.id
                    ? 'border-primary-500 bg-primary-50 hover:bg-primary-50 dark:bg-primary-950/50 dark:hover:bg-primary-950/50 text-primary-700 dark:text-primary-400 font-bold'
                    : 'border-default bg-muted hover:bg-muted text-toned hover:border-accented'
                ]"
                @click="form.category = cat.id"
              >
                <UIcon :name="cat.icon" class="text-base mb-1" />
                {{ cat.label }}
              </UButton>
            </div>
          </div>

          <!-- 시간 -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-muted uppercase mb-1">{{ $t('diary.addModal.timeLabel') }}</label>
              <UInput
                v-model="form.time"
                type="time"
                required
                class="w-full"
              />
            </div>
            <div>
              <label class="block text-xs font-semibold text-muted uppercase mb-1">{{ $t('diary.addModal.sourceLabel') }}</label>
              <USelect
                v-model="form.source"
                :items="sourceOptions"
                class="w-full"
              />
            </div>
          </div>

          <!-- 제목 / 장소 / 상품명 -->
          <div>
            <label class="block text-xs font-semibold text-muted uppercase mb-1">
              {{ form.category === 'location' ? $t('diary.addModal.placeNameLabel') : (form.category === 'expense' || form.category === 'meal' ? $t('diary.addModal.merchantLabel') : $t('diary.addModal.contentTitleLabel')) }}
            </label>
            <UInput
              v-model="form.title"
              type="text"
              required
              :placeholder="form.category === 'location' ? $t('diary.addModal.placeNamePlaceholder') : $t('diary.addModal.contentTitlePlaceholder')"
              class="w-full"
            />
          </div>

          <!-- 금액 (지출/식사일 때 표시) -->
          <div v-if="form.category === 'expense' || form.category === 'meal'">
            <label class="block text-xs font-semibold text-muted uppercase mb-1">{{ $t('diary.addModal.amountLabel') }}</label>
            <UInput
              v-model.number="form.amount"
              type="number"
              :placeholder="$t('diary.addModal.amountPlaceholder')"
              class="w-full"
            />
          </div>

          <!-- 상세 메모 / 설명 -->
          <div>
            <label class="block text-xs font-semibold text-muted uppercase mb-1">{{ $t('diary.addModal.memoLabel') }}</label>
            <UTextarea
              v-model="form.description"
              :rows="3"
              :placeholder="$t('diary.addModal.memoPlaceholder')"
              class="w-full"
            />
          </div>

          <!-- 버튼 -->
          <div class="flex items-center justify-end gap-2 pt-2 border-t border-default">
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              @click="close"
            >
              {{ $t('diary.addModal.cancel') }}
            </UButton>
            <UButton type="submit" color="primary" :loading="isSubmitting">
              {{ $t('diary.addModal.submit') }}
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

const { t } = useI18n()
const isSubmitting = ref(false)

const categories = computed(() => [
  { id: 'location', label: t('diary.addModal.categories.location'), icon: 'i-lucide-map-pin' },
  { id: 'expense', label: t('diary.addModal.categories.expense'), icon: 'i-lucide-credit-card' },
  { id: 'meal', label: t('diary.addModal.categories.meal'), icon: 'i-lucide-utensils' },
  { id: 'browse', label: t('diary.addModal.categories.browse'), icon: 'i-lucide-globe' }
])

const sourceOptions = computed(() => [
  { label: t('diary.addModal.sources.manual'), value: 'manual' },
  { label: t('diary.addModal.sources.card'), value: 'card' },
  { label: t('diary.addModal.sources.timeline'), value: 'timeline' },
  { label: t('diary.addModal.sources.chrome'), value: 'chrome' }
])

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

const notify = useNotify()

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

    notify.success(t('diary.addModal.toast.successTitle'), t('diary.addModal.toast.successDesc', { title: form.title }))
    emit('added')
    close()
  } catch (err: unknown) {
    notify.error(t('diary.addModal.toast.failTitle'), toErrorMessage(err, t('diary.addModal.toast.unknownError')))
  } finally {
    isSubmitting.value = false
  }
}
</script>

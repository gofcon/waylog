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
            {{ $t('diary.editModal.title') }}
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
          <!-- 1. 표시명 (사용자가 지정하는 화면/일기 표시 이름) -->
          <div>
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
          <div>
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
          <div v-if="eventData.lat && eventData.lng" class="p-2 rounded-lg bg-muted border border-default/80 flex items-center justify-between gap-2 text-xs text-muted">
            <GIconText
              icon="i-lucide-map-pin"
              icon-class="text-primary text-sm"
              label-class="font-mono text-[11px]"
              :label="$t('diary.editModal.coordinates', { lat: Number(eventData.lat).toFixed(5), lng: Number(eventData.lng).toFixed(5) })"
            />
            <span class="text-[10px] text-muted shrink-0">{{ $t('diary.editModal.coordinatesHint') }}</span>
          </div>

          <!-- 3. 시간 -->
          <div>
            <label class="block text-xs font-semibold text-toned mb-1">{{ $t('diary.editModal.timeLabel') }}</label>
            <UInput
              v-model="form.time"
              type="time"
              required
              class="w-full"
            />
          </div>

          <!-- 4. 카테고리 선택 -->
          <div>
            <label class="block text-xs font-semibold text-toned mb-1">{{ $t('diary.editModal.categoryLabel') }}</label>
            <div class="grid grid-cols-3 lg:grid-cols-6 gap-1.5">
              <UButton
                v-for="cat in categories"
                :key="cat.id"
                type="button"
                color="neutral"
                variant="ghost"
                :class="[
                  'flex flex-col items-center justify-center gap-0 p-2 rounded-xl border text-xs font-medium transition-all cursor-pointer',
                  form.category === cat.id
                    ? 'border-primary bg-primary-50 hover:bg-primary-50 dark:bg-primary-950/50 dark:hover:bg-primary-950/50 text-primary-strong font-bold shadow-2xs'
                    : 'border-default bg-muted hover:bg-muted text-toned hover:border-accented'
                ]"
                @click="form.category = cat.id"
              >
                <UIcon :name="cat.icon" class="text-base mb-1" />
                {{ cat.label }}
              </UButton>
            </div>
          </div>

          <!-- 5. 금액 (지출/식사일 때 표시) -->
          <div v-if="form.category === 'expense' || form.category === 'meal'">
            <label class="block text-xs font-semibold text-toned mb-1">{{ $t('diary.editModal.amountLabel') }}</label>
            <UInput
              v-model.number="form.amount"
              type="number"
              :placeholder="$t('diary.editModal.amountPlaceholder')"
              class="w-full"
            />
          </div>

          <!-- 6. 상세 메모 / 주소 -->
          <div>
            <label class="block text-xs font-semibold text-toned mb-1">
              {{ form.category === 'location' ? $t('diary.editModal.addressLabel') : $t('diary.editModal.memoLabel') }}
            </label>
            <UTextarea
              v-model="form.description"
              :rows="3"
              :placeholder="$t('diary.editModal.descriptionPlaceholder')"
              class="w-full"
            />
          </div>

          <!-- 7. 조직 공유 (메모·지출 등 개인 항목만, 기본 비공유) -->
          <UFormField
            v-if="isShareable"
            :label="$t('diary.editModal.shareLabel')"
            :description="$t('diary.editModal.shareHint')"
            :ui="{ container: 'mt-1' }"
          >
            <USwitch v-model="form.is_shared" />
          </UFormField>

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

const { t } = useI18n()
const isSubmitting = ref(false)

const categories = computed(() => [
  { id: 'location', label: t('diary.editModal.categories.location'), icon: 'i-lucide-map-pin' },
  { id: 'expense', label: t('diary.editModal.categories.expense'), icon: 'i-lucide-credit-card' },
  { id: 'meal', label: t('diary.editModal.categories.meal'), icon: 'i-lucide-utensils' },
  { id: 'browse', label: t('diary.editModal.categories.browse'), icon: 'i-lucide-globe' },
  { id: 'media', label: t('diary.editModal.categories.media'), icon: 'i-lucide-music' },
  { id: 'custom', label: t('diary.editModal.categories.custom'), icon: 'i-lucide-check-circle' }
])

const form = reactive({
  custom_title: '',
  title: '',
  description: '',
  category: 'custom',
  time: '12:00',
  amount: null as number | null,
  is_shared: false
})

// 방문 기록(timeline/owntracks)은 항상 조직 공유, 웹기록(chrome)은 공유 불가
const NON_SHAREABLE_SOURCES = ['timeline', 'owntracks', 'chrome']
// 다른 구성원의 기록은 보기만 (서버도 403 으로 거부)
const isReadonly = computed(() => props.eventData?.can_modify === false)
const isShareable = computed(() => !isReadonly.value && !NON_SHAREABLE_SOURCES.includes(String(props.eventData?.source || '')))

watch(() => props.eventData, (newVal) => {
  if (newVal) {
    form.custom_title = newVal.custom_title || newVal.title || ''
    form.title = newVal.title || ''
    form.description = newVal.description || ''
    form.category = newVal.category || 'custom'
    form.amount = newVal.amount !== undefined ? newVal.amount : null
    form.is_shared = Number(newVal.is_shared) === 1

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
        custom_title: form.custom_title,
        title: form.title,
        description: form.description,
        category: form.category,
        timestamp: newTimestamp,
        amount: form.amount,
        ...(isShareable.value ? { is_shared: form.is_shared } : {})
      }
    })

    emit('updated', res.event)
    close()
  } catch (err: unknown) {
    notify.error(t('diary.editModal.toast.failTitle'), toErrorMessage(err, t('diary.editModal.toast.unknownError')))
  } finally {
    isSubmitting.value = false
  }
}
</script>

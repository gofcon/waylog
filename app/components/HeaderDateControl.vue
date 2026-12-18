<script setup lang="ts">
import { CalendarDate, parseDate } from '@internationalized/date'
import dayjs from 'dayjs'

/**
 * 헤더 공통 날짜 컨트롤
 * - 달력에서 하루를 두 번 누르면 단일 날짜, 시작·끝을 누르면 구간 (목록 조회용)
 * - 구간이면 마지막 날이 단일 날짜가 필요한 화면(일기·동기화 등)의 날짜
 */
const { selectedDate, rangeFrom, isRange, rangeDays, setRange, setDate, prevDay, nextDay, goToday }
  = useSelectedDate()

const isOpen = ref(false)

type CalendarRange = { start: CalendarDate | undefined, end: CalendarDate | undefined }
const toCalendarDate = (key: string) => parseDate(key)
const draft = ref<CalendarRange>({ start: undefined, end: undefined })

watch(isOpen, (open) => {
  if (open) {
    draft.value = { start: toCalendarDate(rangeFrom.value), end: toCalendarDate(selectedDate.value) }
  }
})

const onRangeUpdate = (value: unknown) => {
  const next = (value || {}) as CalendarRange
  draft.value = next
  // 시작·끝을 모두 고르면 적용 (같은 날을 두 번 누르면 단일 날짜)
  if (next.start && next.end) {
    setRange(next.start.toString(), next.end.toString())
    isOpen.value = false
  }
}

const selectToday = () => {
  goToday()
  isOpen.value = false
}

const label = computed(() => {
  if (!isRange.value) return selectedDate.value
  const from = dayjs(rangeFrom.value)
  const to = dayjs(selectedDate.value)
  // 같은 해면 월-일만
  const fmt = from.year() === to.year() ? 'MM-DD' : 'YYYY-MM-DD'
  return `${from.format(fmt)} ~ ${to.format(fmt)}`
})
</script>

<template>
  <div
    class="h-[30px] inline-flex items-center gap-0.5 rounded-lg bg-white/10 border border-white/20 px-1 text-white"
    role="group"
    :aria-label="$t('date.groupLabel')"
  >
    <UButton
      type="button"
      color="neutral"
      variant="ghost"
      size="xs"
      square
      icon="i-lucide-chevron-left"
      class="size-6 p-0 justify-center rounded-md hover:bg-white/15 active:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer"
      :ui="{ leadingIcon: 'size-3.5' }"
      :title="isRange ? $t('date.prevRange', { days: rangeDays }) : $t('date.prevDay')"
      :aria-label="isRange ? $t('date.prevRange', { days: rangeDays }) : $t('date.prevDay')"
      @click="prevDay"
    />

    <UPopover v-model:open="isOpen" :content="{ align: 'center', sideOffset: 8 }">
      <UButton
        type="button"
        color="neutral"
        variant="ghost"
        size="xs"
        class="gap-1 px-1.5 py-0.5 rounded-md hover:bg-white/15 active:bg-white/15 text-xs font-semibold tabular-nums text-white hover:text-white transition-colors cursor-pointer"
        :title="$t('date.selectDate')"
        :aria-label="$t('date.selectDate')"
      >
        <UIcon
          :name="isRange ? 'i-lucide-calendar-range' : 'i-lucide-calendar'"
          class="size-3.5 text-white/80 hidden lg:inline"
        />
        <span>{{ label }}</span>
        <UBadge
          v-if="isRange"
          :label="$t('date.rangeDays', { days: rangeDays })"
          size="xs"
          color="neutral"
          variant="soft"
          class="hidden lg:inline-flex"
        />
      </UButton>

      <template #content>
        <div class="p-2 space-y-2">
          <UCalendar
            range
            :model-value="draft"
            :max-value="new CalendarDate(2100, 12, 31)"
            @update:model-value="onRangeUpdate"
          />
          <footer class="flex items-center justify-between gap-2 px-1 border-t border-default pt-2">
            <p class="text-[11px] text-muted max-w-[200px]">
              {{ $t('date.rangeHint', { max: MAX_RANGE_DAYS }) }}
            </p>
            <div class="flex items-center gap-1 shrink-0">
              <UButton
                v-if="isRange"
                size="xs"
                color="neutral"
                variant="ghost"
                :label="$t('date.singleDay')"
                @click="setDate(selectedDate); isOpen = false"
              />
              <UButton
                size="xs"
                color="primary"
                variant="soft"
                :label="$t('date.today')"
                @click="selectToday"
              />
            </div>
          </footer>
        </div>
      </template>
    </UPopover>

    <UButton
      type="button"
      color="neutral"
      variant="ghost"
      size="xs"
      square
      icon="i-lucide-chevron-right"
      class="size-6 p-0 justify-center rounded-md hover:bg-white/15 active:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer"
      :ui="{ leadingIcon: 'size-3.5' }"
      :title="isRange ? $t('date.nextRange', { days: rangeDays }) : $t('date.nextDay')"
      :aria-label="isRange ? $t('date.nextRange', { days: rangeDays }) : $t('date.nextDay')"
      @click="nextDay"
    />
  </div>
</template>

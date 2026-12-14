<script setup lang="ts">
const { selectedDate, setDate, prevDay, nextDay }
  = useSelectedDate()
const dateInputRef = ref<HTMLInputElement | null>(null)

const onDateInput = (event: Event) => {
  const val = (event.target as HTMLInputElement).value
  if (val) setDate(val)
}

const openNativePicker = () => {
  const el = dateInputRef.value
  if (!el) return
  if (typeof el.showPicker === 'function') {
    try {
      el.showPicker()
      return
    } catch {
      // Fallback to focus
    }
  }
  el.focus()
}
</script>

<template>
  <div
    class="h-[30px] inline-flex items-center gap-0.5 rounded-lg bg-white/10 border border-white/20 px-1 text-white"
    role="group"
    :aria-label="$t('date.groupLabel')"
  >
    <button
      type="button"
      class="inline-flex items-center justify-center size-6 rounded-md hover:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer"
      :title="$t('date.prevDay')"
      :aria-label="$t('date.prevDay')"
      @click="prevDay"
    >
      <UIcon name="i-lucide-chevron-left" class="size-3.5" />
    </button>

    <div class="relative inline-flex items-center">
      <button
        type="button"
        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:bg-white/15 text-xs font-semibold tabular-nums text-white transition-colors cursor-pointer"
        :title="$t('date.selectDate')"
        @click="openNativePicker"
      >
        <UIcon
          name="i-lucide-calendar"
          class="size-3.5 text-white/80 hidden sm:inline"
        />
        <span>{{ selectedDate }}</span>
        <!-- <span class="text-[11px] font-medium text-white/75 hidden md:inline"
          >({{ dayOfWeek }})</span
        > -->
      </button>
      <input
        ref="dateInputRef"
        type="date"
        :value="selectedDate"
        :aria-label="$t('date.dateInput')"
        class="sr-only"
        @input="onDateInput"
        @change="onDateInput"
      >
    </div>

    <button
      type="button"
      class="inline-flex items-center justify-center size-6 rounded-md hover:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer"
      :title="$t('date.nextDay')"
      :aria-label="$t('date.nextDay')"
      @click="nextDay"
    >
      <UIcon name="i-lucide-chevron-right" class="size-3.5" />
    </button>

    <!-- <button
      v-if="!isToday"
      type="button"
      class="ml-0.5 px-1.5 py-0.5 rounded-md bg-white/20 hover:bg-white/30 text-[11px] font-semibold text-white transition-colors cursor-pointer hidden sm:inline-flex"
      title="오늘로 이동"
      @click="goToday"
    >
      오늘
    </button> -->
  </div>
</template>

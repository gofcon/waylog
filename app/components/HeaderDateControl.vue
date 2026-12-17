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
    <UButton
      type="button"
      color="neutral"
      variant="ghost"
      size="xs"
      square
      icon="i-lucide-chevron-left"
      class="size-6 p-0 justify-center rounded-md hover:bg-white/15 active:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer"
      :ui="{ leadingIcon: 'size-3.5' }"
      :title="$t('date.prevDay')"
      :aria-label="$t('date.prevDay')"
      @click="prevDay"
    />

    <div class="relative inline-flex items-center">
      <UButton
        type="button"
        color="neutral"
        variant="ghost"
        size="xs"
        class="gap-1 px-1.5 py-0.5 rounded-md hover:bg-white/15 active:bg-white/15 text-xs font-semibold tabular-nums text-white hover:text-white transition-colors cursor-pointer"
        :title="$t('date.selectDate')"
        @click="openNativePicker"
      >
        <UIcon
          name="i-lucide-calendar"
          class="size-3.5 text-white/80 hidden lg:inline"
        />
        <span>{{ selectedDate }}</span>
      </UButton>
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

    <UButton
      type="button"
      color="neutral"
      variant="ghost"
      size="xs"
      square
      icon="i-lucide-chevron-right"
      class="size-6 p-0 justify-center rounded-md hover:bg-white/15 active:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer"
      :ui="{ leadingIcon: 'size-3.5' }"
      :title="$t('date.nextDay')"
      :aria-label="$t('date.nextDay')"
      @click="nextDay"
    />
  </div>
</template>

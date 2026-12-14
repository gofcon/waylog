<template>
  <URadioGroup
    v-model="modelValue"
    :items="items"
    :variant="variant === 'card' ? 'card' : 'list'"
    indicator="hidden"
    orientation="horizontal"
    color="neutral"
    size="sm"
    :aria-label="ariaLabel"
    :ui="radioUi"
  >
    <template #label="{ item }">
      <template v-if="variant === 'card'">
        <span
          class="size-7 rounded-full inline-flex items-center justify-center text-white shadow-xs"
          :style="{ backgroundColor: item.color }"
        >
          <UIcon v-if="modelValue === item.value" name="i-lucide-check" class="size-3.5 stroke-[3]" />
        </span>
        <span class="block mt-1 text-xs font-semibold text-default">
          {{ item.label }}
        </span>
      </template>

      <UTooltip v-else :text="item.label">
        <span
          :style="{ backgroundColor: item.color }"
          :class="[
            'size-6 rounded-full inline-flex items-center justify-center text-white transition-transform cursor-pointer',
            modelValue === item.value
              ? 'ring-2 ring-offset-2 ring-accented scale-110'
              : 'hover:scale-105 opacity-80 hover:opacity-100'
          ]"
        >
          <UIcon v-if="modelValue === item.value" name="i-lucide-check" class="size-3 stroke-[3]" />
        </span>
      </UTooltip>
    </template>
  </URadioGroup>
</template>

<script setup lang="ts">
export interface ColorSwatchItem {
  value: string
  color: string
  label: string
}

const modelValue = defineModel<string>({ required: true })

const props = withDefaults(defineProps<{
  items: ColorSwatchItem[]
  variant?: 'card' | 'circle'
  ariaLabel?: string
}>(), {
  variant: 'card',
  ariaLabel: undefined
})

const radioUi = computed(() =>
  props.variant === 'card'
    ? {
        fieldset: 'grid grid-cols-2 lg:grid-cols-6 gap-2.5',
        item: 'p-3 rounded-xl justify-center cursor-pointer',
        container: 'sr-only',
        wrapper: 'w-full flex flex-col items-center text-center',
        label: 'flex flex-col items-center gap-0.5 cursor-pointer'
      }
    : {
        fieldset: 'flex flex-wrap items-center gap-1.5',
        item: 'items-center',
        container: 'sr-only',
        wrapper: 'w-auto',
        label: 'inline-flex items-center cursor-pointer'
      }
)
</script>

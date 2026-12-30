<template>
  <!-- 앱처럼 세 줄까지 보이고, 넘치면 더 보기 / 접기 -->
  <div>
    <p
      :id="textId"
      ref="textEl"
      :class="['whitespace-pre-line break-words', isOpen ? '' : 'line-clamp-3']"
    >
      {{ text }}
    </p>
    <UButton
      v-if="isOpen || isClamped"
      size="xs"
      color="primary"
      variant="link"
      class="px-0"
      :trailing-icon="isOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
      :label="isOpen ? $t('activity.messageList.collapse') : $t('activity.messageList.expand')"
      :aria-expanded="isOpen"
      :aria-controls="textId"
      @click.stop="isOpen = !isOpen"
    />
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ text: string }>()

const textId = useId()
const textEl = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const isClamped = ref(false)

const measure = () => {
  const el = textEl.value
  if (el && !isOpen.value) isClamped.value = el.scrollHeight > el.clientHeight + 1
}

let observer: ResizeObserver | null = null
onMounted(() => {
  observer = new ResizeObserver(measure)
  if (textEl.value) observer.observe(textEl.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.text, measure, { flush: 'post' })
</script>

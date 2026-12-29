<template>
  <UPopover v-model:open="isOpen" :ui="{ content: 'p-0.5' }">
    <UButton
      icon="i-lucide-link"
      color="neutral"
      active-color="primary"
      variant="ghost"
      active-variant="soft"
      size="sm"
      :active="isLink"
      :title="$t('diary.editor.toolbar.link')"
      :aria-label="$t('diary.editor.toolbar.link')"
    />
    <template #content>
      <UInput
        v-model="url"
        autofocus
        type="url"
        variant="none"
        :placeholder="$t('diary.editor.toolbar.linkPrompt')"
        :aria-label="$t('diary.editor.toolbar.linkPrompt')"
        :ui="{ trailing: 'pe-0.5' }"
        class="w-72"
        @keydown.enter.prevent="setLink"
      >
        <template #trailing>
          <UButton
            icon="i-lucide-corner-down-left"
            variant="ghost"
            size="sm"
            :disabled="!url.trim()"
            :title="$t('diary.editor.toolbar.linkApply')"
            :aria-label="$t('diary.editor.toolbar.linkApply')"
            @click="setLink"
          />
          <UButton
            v-if="isLink"
            icon="i-lucide-unlink"
            color="neutral"
            variant="ghost"
            size="sm"
            :title="$t('diary.editor.toolbar.linkRemove')"
            :aria-label="$t('diary.editor.toolbar.linkRemove')"
            @click="removeLink"
          />
        </template>
      </UInput>
    </template>
  </UPopover>
</template>

<script setup lang="ts">
import type { Editor } from '@tiptap/core'

const props = defineProps<{ editor: Editor }>()

const isOpen = ref(false)
const url = ref('')
const isLink = computed(() => props.editor.isActive('link'))

watch(isOpen, (open) => {
  if (open) url.value = props.editor.getAttributes('link').href || ''
})

const setLink = () => {
  const value = url.value.trim()
  if (!value) return
  const href = /^[a-z][a-z\d+.-]*:|^\//i.test(value) ? value : `https://${value}`
  const chain = props.editor.chain().focus()
  if (props.editor.state.selection.empty && !isLink.value) {
    chain.insertContent({ type: 'text', text: value, marks: [{ type: 'link', attrs: { href } }] }).run()
  } else {
    chain.extendMarkRange('link').setLink({ href }).run()
  }
  isOpen.value = false
}

const removeLink = () => {
  props.editor.chain().focus().extendMarkRange('link').unsetLink().run()
  isOpen.value = false
}
</script>

<template>
  <!-- 활동 > AI: Claude · ChatGPT 대화 내보내기 파일 가져오기 -->
  <UModal
    v-model:open="open"
    :title="$t('activity.ai.import.title')"
    :description="$t('activity.ai.import.description')"
    :dismissible="!isImporting"
    :ui="{ content: 'max-w-lg' }"
  >
    <template #body>
      <div class="space-y-4">
        <UAccordion
          :items="howToItems"
          :ui="{ trigger: 'text-sm', body: 'text-sm text-muted whitespace-pre-line' }"
        />

        <UFileUpload
          v-model="files"
          multiple
          accept=".zip,.json,application/zip,application/json"
          icon="i-lucide-file-archive"
          layout="list"
          :label="$t('activity.ai.import.fileLabel')"
          :description="$t('activity.ai.import.fileDescription')"
          :disabled="isImporting"
          class="w-full"
        />

        <GLoading v-if="isReading" variant="inline" :label="$t('activity.ai.import.reading')" />

        <UAlert
          v-if="errorKey"
          color="warning"
          variant="subtle"
          icon="i-lucide-triangle-alert"
          :title="$t(`activity.ai.import.errors.${errorKey}.title`)"
          :description="$t(`activity.ai.import.errors.${errorKey}.description`)"
        />

        <!-- 미리보기: 무엇이 들어올지 -->
        <dl
          v-if="preview && !result"
          class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm"
        >
          <dt class="text-muted">
            {{ $t('activity.ai.import.previewConversations') }}
          </dt>
          <dd class="text-highlighted font-semibold">
            {{ $t('activity.ai.import.conversationCount', { count: f.number(preview.conversations), claude: f.number(preview.claude), chatgpt: f.number(preview.chatgpt) }) }}
          </dd>
          <dt class="text-muted">
            {{ $t('activity.ai.import.previewRecords') }}
          </dt>
          <dd class="text-highlighted font-semibold">
            {{ $t('activity.ai.import.recordCount', { count: f.number(preview.records) }) }}
          </dd>
          <dt class="text-muted">
            {{ $t('activity.ai.import.previewRange') }}
          </dt>
          <dd class="text-highlighted font-mono tabular-nums">
            {{ preview.from }} ~ {{ preview.to }}
          </dd>
        </dl>

        <UProgress
          v-if="isImporting"
          :model-value="progress.done"
          :max="progress.total || 1"
          status
        />

        <UAlert
          v-if="result"
          color="primary"
          variant="subtle"
          icon="i-lucide-check-circle-2"
          :title="$t('activity.ai.import.doneTitle')"
          :description="$t('activity.ai.import.doneDescription', { inserted: f.number(result.inserted), updated: f.number(result.updated) })"
        />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          :disabled="isImporting"
          @click="open = false"
        >
          {{ result ? $t('activity.ai.import.close') : $t('activity.ai.import.cancel') }}
        </UButton>
        <UButton
          v-if="!result"
          color="primary"
          icon="i-lucide-download"
          :disabled="!preview || isReading"
          :loading="isImporting"
          @click="runImport"
        >
          {{ $t('activity.ai.import.submit') }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import type { AccordionItem } from '@nuxt/ui'

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  imported: [result: AiExportResult]
}>()

const { t } = useI18n()
const f = useFormat()
const notify = useNotify()
const { files, isReading, isImporting, errorKey, preview, progress, result, reset, importAll } = useAiExportImport()

const howToItems = computed<AccordionItem[]>(() => [
  { label: t('activity.ai.import.howClaudeTitle'), icon: 'i-simple-icons-claude', content: t('activity.ai.import.howClaude') },
  { label: t('activity.ai.import.howChatgptTitle'), icon: 'i-simple-icons-openai', content: t('activity.ai.import.howChatgpt') }
])

// 다시 열면 처음부터
watch(open, (value) => {
  if (value) reset()
})

async function runImport() {
  try {
    const done = await importAll()
    if (done) emit('imported', done)
  } catch (err) {
    notify.fromError(err, t('activity.ai.import.failTitle'))
  }
}
</script>

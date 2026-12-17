<template>
  <div class="flex flex-col h-full">
    <!-- 일기 메타데이터 바 (제목, 날씨, 기분, 저장 버튼) -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-default"
    >
      <!-- 제목 인풋 -->
      <div class="flex-1 min-w-[200px]">
        <UInput
          v-model="journalData.title"
          variant="none"
          :placeholder="$t('diary.editor.titlePlaceholder')"
          class="w-full"
          :ui="{ base: 'px-0 py-0 font-bold text-base lg:text-lg text-highlighted placeholder:text-dimmed' }"
          @update:model-value="markDirty"
        />
      </div>

      <!-- 날씨 & 기분 선택 & 저장 -->
      <div class="flex items-center gap-2">
        <!-- 날씨 선택 -->
        <USelect
          v-model="journalData.weather"
          :items="weatherOptions"
          size="xs"
          :aria-label="$t('diary.editor.weatherLabel')"
          class="h-7 cursor-pointer"
          @update:model-value="markDirty"
        />

        <!-- 기분 선택 -->
        <USelect
          v-model="journalData.mood"
          :items="moodOptions"
          size="xs"
          :aria-label="$t('diary.editor.moodLabel')"
          class="h-7 cursor-pointer"
          @update:model-value="markDirty"
        />

        <!-- 저장 버튼 -->
        <UButton
          :color="!isSaved || isSaving ? 'primary' : 'neutral'"
          :variant="!isSaved || isSaving ? 'solid' : hasSavedRecord ? 'soft' : 'outline'"
          size="xs"
          class="h-7"
          :icon="isSaved && hasSavedRecord && !isSaving ? 'i-lucide-check' : 'i-lucide-save'"
          :loading="isSaving"
          :disabled="isSaved && !isSaving"
          :title="
            !isSaved
              ? $t('diary.editor.saveTooltipDirty')
              : hasSavedRecord
                ? $t('diary.editor.saveTooltipSaved')
                : $t('diary.editor.saveTooltipEmpty')
          "
          @click="saveJournal(false)"
        >
          {{ isSaving ? $t('diary.editor.saving') : isSaved && hasSavedRecord ? $t('diary.editor.saved') : $t('diary.editor.save') }}
        </UButton>
      </div>
    </div>

    <!-- 에디터 툴바 & 뷰 모드 전환 -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 py-1.5 mb-2 bg-muted rounded-xl px-2.5 border border-default/70 text-xs"
    >
      <!-- 텍스트 서식 툴바 -->
      <div class="flex items-center gap-1">
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          square
          icon="i-lucide-heading"
          class="hover:bg-accented cursor-pointer"
          :title="$t('diary.editor.toolbar.heading')"
          :aria-label="$t('diary.editor.toolbar.heading')"
          @click="insertText('## ')"
        />
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          square
          icon="i-lucide-bold"
          class="hover:bg-accented cursor-pointer"
          :title="$t('diary.editor.toolbar.bold')"
          :aria-label="$t('diary.editor.toolbar.bold')"
          @click="insertText($t('diary.editor.toolbar.boldSnippet'))"
        />
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          square
          icon="i-lucide-italic"
          class="hover:bg-accented cursor-pointer"
          :title="$t('diary.editor.toolbar.italic')"
          :aria-label="$t('diary.editor.toolbar.italic')"
          @click="insertText($t('diary.editor.toolbar.italicSnippet'))"
        />
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          square
          icon="i-lucide-list"
          class="hover:bg-accented cursor-pointer"
          :title="$t('diary.editor.toolbar.list')"
          :aria-label="$t('diary.editor.toolbar.list')"
          @click="insertText('- ')"
        />
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          square
          icon="i-lucide-code"
          class="hover:bg-accented cursor-pointer"
          :title="$t('diary.editor.toolbar.inlineCode')"
          :aria-label="$t('diary.editor.toolbar.inlineCode')"
          @click="insertText($t('diary.editor.toolbar.codeSnippet'))"
        />
        <span class="w-px h-4 bg-accented mx-1" />

        <!-- 타임라인 활동 요약 삽입 버튼 -->
        <UButton
          size="xs"
          color="warning"
          variant="subtle"
          icon="i-lucide-sparkles"
          :title="$t('diary.editor.insertSummaryTooltip')"
          @click="insertTimelineSummary"
        >
          {{ $t('diary.editor.insertSummary') }}
        </UButton>
      </div>

      <!-- 뷰 모드 전환 (Split / Editor / Preview) -->
      <div
        class="flex items-center gap-1 bg-accented/70 p-0.5 rounded-lg text-[11px]"
      >
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          :class="[
            'px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer',
            viewMode === 'split'
              ? 'bg-default hover:bg-default shadow-xs text-primary-700 dark:text-primary-400'
              : 'text-muted hover:text-highlighted hover:bg-transparent'
          ]"
          @click="viewMode = 'split'"
        >
          {{ $t('diary.editor.viewMode.split') }}
        </UButton>
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          :class="[
            'px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer',
            viewMode === 'editor'
              ? 'bg-default hover:bg-default shadow-xs text-primary-700 dark:text-primary-400'
              : 'text-muted hover:text-highlighted hover:bg-transparent'
          ]"
          @click="viewMode = 'editor'"
        >
          {{ $t('diary.editor.viewMode.editor') }}
        </UButton>
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          :class="[
            'px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer',
            viewMode === 'preview'
              ? 'bg-default hover:bg-default shadow-xs text-primary-700 dark:text-primary-400'
              : 'text-muted hover:text-highlighted hover:bg-transparent'
          ]"
          @click="viewMode = 'preview'"
        >
          {{ $t('diary.editor.viewMode.preview') }}
        </UButton>
      </div>
    </div>

    <!-- 에디터 및 미리보기 영역 -->
    <div class="flex-1 min-h-0 grid gap-3" :class="viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1' ">
      <!-- 편집기 텍스트영역 -->
      <div v-show="viewMode === 'split' || viewMode === 'editor'" class="flex flex-col min-h-0 h-full">
        <UTextarea
          ref="textareaRef"
          v-model="journalData.content"
          :placeholder="$t('diary.editor.contentPlaceholder')"
          class="flex-1 min-h-0 flex flex-col"
          :ui="{ base: 'flex-1 min-h-0 h-full w-full p-3 font-mono text-sm leading-relaxed bg-muted/50 rounded-xl resize-none overflow-y-auto custom-scrollbar' }"
          @update:model-value="markDirty"
          @keydown.ctrl.s.prevent="saveJournal(false)"
        />
      </div>

      <!-- 마크다운 실시간 미리보기 -->
      <div v-show="viewMode === 'split' || viewMode === 'preview'" class="flex-1 min-h-0 p-4 bg-muted/50 border border-default/80 rounded-xl overflow-y-auto custom-scrollbar">
        <!-- eslint-disable-next-line vue/no-v-html -- markdown-it(html: false)로 원시 HTML이 이스케이프됨 -->
        <div v-if="renderedMarkdown" class="doc-markdown text-sm max-w-none" v-html="renderedMarkdown" />
        <div v-else class="text-xs text-muted italic py-8 text-center">
          {{ $t('diary.editor.previewEmpty') }}
        </div>
      </div>
    </div>

    <!-- 하단 태그 입력 영역 -->
    <div class="pt-3 mt-3 border-t border-muted flex items-center gap-2 text-xs">
      <UIcon name="i-lucide-tag" class="text-muted text-sm" />
      <UInput
        v-model="journalData.tags"
        variant="none"
        size="xs"
        :placeholder="$t('diary.editor.tagsPlaceholder')"
        class="flex-1"
        :ui="{ base: 'px-0 py-0 text-toned placeholder:text-dimmed' }"
        @update:model-value="markDirty"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import MarkdownIt from 'markdown-it'
import type { Journal, TimelineEvent } from '#shared/types/domain'

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true
})

const props = defineProps<{
  journal: Partial<Journal>
  events: TimelineEvent[]
  currentDate: string
}>()

const emit = defineEmits<{
  (e: 'saved'): void
}>()

const { t } = useI18n()
const notify = useNotify()
const f = useFormat()

const viewMode = ref<'split' | 'editor' | 'preview'>('split')
const textareaRef = ref<{ textareaRef?: HTMLTextAreaElement | null } | null>(null)
const isSaving = ref(false)
const isSaved = ref(true)
const hasSavedRecord = ref(false)
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null
let loadedDate = props.currentDate

const weatherOptions = computed(() => [
  { label: t('diary.editor.weather.sunny'), value: 'sunny' },
  { label: t('diary.editor.weather.cloudy'), value: 'cloudy' },
  { label: t('diary.editor.weather.rain'), value: 'rain' },
  { label: t('diary.editor.weather.snow'), value: 'snow' },
  { label: t('diary.editor.weather.windy'), value: 'windy' }
])

const moodOptions = computed(() => [
  { label: t('diary.editor.mood.excited'), value: 'excited' },
  { label: t('diary.editor.mood.good'), value: 'good' },
  { label: t('diary.editor.mood.neutral'), value: 'neutral' },
  { label: t('diary.editor.mood.tired'), value: 'tired' },
  { label: t('diary.editor.mood.sad'), value: 'sad' }
])

const journalData = reactive({
  title: '',
  content: '',
  weather: 'sunny',
  mood: 'good',
  tags: ''
})

const clearAutoSaveTimer = () => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer)
    autoSaveTimer = null
  }
}

const AUTO_SAVE_DELAY_MS = 10 * 60 * 1000

const scheduleAutoSave = () => {
  clearAutoSaveTimer()
  autoSaveTimer = setTimeout(() => {
    if (!isSaved.value && !isSaving.value) {
      saveJournal(true)
    }
  }, AUTO_SAVE_DELAY_MS)
}

const markDirty = () => {
  isSaved.value = false
  scheduleAutoSave()
}

const saveSnapshotForDate = async (
  targetDate: string,
  snapshot: typeof journalData,
  silent: boolean
) => {
  if (!targetDate) return
  isSaving.value = true
  clearAutoSaveTimer()
  try {
    await $fetch(`/api/journal/${targetDate}`, {
      method: 'POST',
      body: {
        title: snapshot.title,
        content: snapshot.content,
        weather: snapshot.weather,
        mood: snapshot.mood,
        tags: snapshot.tags
      }
    })
    if (targetDate === props.currentDate) {
      const unchangedWhileSaving
        = journalData.title === snapshot.title
          && journalData.content === snapshot.content
          && journalData.weather === snapshot.weather
          && journalData.mood === snapshot.mood
          && journalData.tags === snapshot.tags
      hasSavedRecord.value = true
      if (unchangedWhileSaving) {
        isSaved.value = true
      }
    }
    if (!silent) {
      emit('saved')
      notify.success(t('diary.editor.toast.saveSuccessTitle'), t('diary.editor.toast.saveSuccessDesc', { date: targetDate }))
    }
  } catch (err: unknown) {
    notify.error(t('diary.editor.toast.saveFailTitle'), toErrorMessage(err, t('diary.editor.toast.unknownError')))
  } finally {
    isSaving.value = false
  }
}

// 날짜 이동 시 미저장 내용이 있으면 이전 날짜로 즉시 자동 플러시
watch(
  () => props.currentDate,
  (newDate, oldDate) => {
    if (oldDate && newDate !== oldDate && !isSaved.value) {
      const snapshot = { ...journalData }
      clearAutoSaveTimer()
      void saveSnapshotForDate(oldDate, snapshot, true)
    }
    loadedDate = newDate
  }
)

// 부모 컴포넌트 데이터 동기화
watch(
  () => props.journal,
  (val) => {
    if (val) {
      clearAutoSaveTimer()
      journalData.title = val.title || ''
      journalData.content = val.content || ''
      journalData.weather = val.weather || 'sunny'
      journalData.mood = val.mood || 'good'
      journalData.tags = val.tags || ''
      isSaved.value = true
      hasSavedRecord.value
        = val.isNew === false || Boolean(val.updated_at || val.created_at)
      loadedDate = props.currentDate
    }
  },
  { immediate: true, deep: true }
)

const renderedMarkdown = computed(() => {
  if (!journalData.content) return ''
  return md.render(journalData.content)
})

const insertText = (snippet: string) => {
  const el = textareaRef.value?.textareaRef
  if (!el) return
  const start = el.selectionStart
  const end = el.selectionEnd
  const text = el.value
  el.value = text.substring(0, start) + snippet + text.substring(end)
  journalData.content = el.value
  markDirty()
  nextTick(() => {
    el.focus()
    el.selectionStart = el.selectionEnd = start + snippet.length
  })
}

const insertTimelineSummary = () => {
  if (props.events.length === 0) {
    notify.warning(t('diary.editor.toast.noTimelineTitle'), t('diary.editor.toast.noTimelineDesc'))
    return
  }

  const places = props.events.filter(e => e.category === 'location')
  const expenses = props.events.filter(e => e.amount)
  const totalExpense = expenses.reduce(
    (acc, curr) => acc + (curr.amount || 0),
    0
  )

  let summaryMd = `\n\n### ${t('diary.editor.summary.placesHeading')}\n`
  if (places.length > 0) {
    places.forEach((p) => {
      const time = p.timestamp.includes('T')
        ? p.timestamp.split('T')[1].substring(0, 5)
        : p.timestamp
      summaryMd += `- **${time}** ${p.title}\n`
    })
  } else {
    summaryMd += `- ${t('diary.editor.summary.noPlaces')}\n`
  }

  summaryMd += `\n### ${t('diary.editor.summary.expensesHeading', { amount: f.number(totalExpense) })}\n`
  if (expenses.length > 0) {
    summaryMd += `| ${t('diary.editor.summary.tableTime')} | ${t('diary.editor.summary.tableItem')} | ${t('diary.editor.summary.tableAmount')} |\n| :--- | :--- | :--- |\n`
    expenses.forEach((e) => {
      const time = e.timestamp.includes('T')
        ? e.timestamp.split('T')[1].substring(0, 5)
        : e.timestamp
      summaryMd += `| ${time} | ${e.title} | ${t('diary.editor.summary.amountUnit', { amount: f.number(e.amount ?? 0) })} |\n`
    })
  } else {
    summaryMd += `- ${t('diary.editor.summary.noExpenses')}\n`
  }
  summaryMd += `\n`

  journalData.content = (journalData.content || '').trimEnd() + summaryMd
  markDirty()
}

const saveJournal = async (silent = false) => {
  await saveSnapshotForDate(
    loadedDate || props.currentDate,
    { ...journalData },
    silent
  )
}

const handleBeforeUnload = (e: BeforeUnloadEvent) => {
  if (!isSaved.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
  if (!isSaved.value && loadedDate) {
    const snapshot = { ...journalData }
    clearAutoSaveTimer()
    void saveSnapshotForDate(loadedDate, snapshot, true)
  } else {
    clearAutoSaveTimer()
  }
})
</script>

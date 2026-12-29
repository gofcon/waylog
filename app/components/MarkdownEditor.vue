<template>
  <div class="flex flex-col h-full" @focusout="flushOnLeave">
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
        <UBadge
          v-if="isDraft"
          color="warning"
          variant="subtle"
          size="sm"
          icon="i-lucide-file-pen-line"
          :title="$t('diary.editor.draft.badgeTooltip')"
        >
          {{ $t('diary.editor.draft.badge') }}
        </UBadge>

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
          :color="!isSaved || isDraft || isSaving ? 'primary' : 'neutral'"
          :variant="!isSaved || isDraft || isSaving ? 'solid' : hasSavedRecord ? 'soft' : 'outline'"
          size="xs"
          class="h-7"
          :icon="isSaved && hasSavedRecord && !isSaving ? 'i-lucide-check' : 'i-lucide-save'"
          :loading="isSaving"
          :disabled="isSaved && !isDraft && !isSaving"
          :title="
            !isSaved || isDraft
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

    <!-- 도구 모음: 서식(편집기) + 요약 · 초안 · 마크다운 원문 -->
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pb-2 mb-2 border-b border-muted">
      <UEditorToolbar
        v-if="editor && !isSourceMode"
        :editor="editor"
        :items="toolbarItems"
        size="xs"
        class="min-w-0 flex-wrap"
      />
      <div class="flex items-center gap-1 ms-auto">
        <UButton
          v-if="hasDraftFolder"
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-file-down"
          :loading="isLoadingDraft"
          :title="$t('diary.editor.draft.loadTooltip')"
          @click="loadDraft"
        >
          {{ $t('diary.editor.draft.load') }}
        </UButton>
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-sparkles"
          :title="$t('diary.editor.insertSummaryTooltip')"
          @click="insertTimelineSummary"
        >
          {{ $t('diary.editor.insertSummary') }}
        </UButton>
        <UButton
          size="xs"
          color="neutral"
          :variant="isSourceMode ? 'soft' : 'ghost'"
          square
          icon="i-lucide-code-xml"
          :title="isSourceMode ? $t('diary.editor.source.hide') : $t('diary.editor.source.show')"
          :aria-label="isSourceMode ? $t('diary.editor.source.hide') : $t('diary.editor.source.show')"
          :aria-pressed="isSourceMode"
          @click="toggleSourceMode"
        />
      </div>
    </div>

    <!-- 본문: 저장 형식은 마크다운 그대로 -->
    <div class="flex-1 min-h-0 flex flex-col" @keydown.ctrl.s.prevent="saveJournal(false)" @keydown.meta.s.prevent="saveJournal(false)">
      <UTextarea
        v-if="isSourceMode"
        v-model="journalData.content"
        :placeholder="$t('diary.editor.contentPlaceholder')"
        class="flex-1 min-h-0 flex flex-col"
        :ui="{ base: 'flex-1 min-h-0 h-full w-full p-3 font-mono text-sm leading-relaxed resize-none overflow-y-auto custom-scrollbar' }"
        @update:model-value="markDirty"
      />
      <UEditor
        v-else
        :key="editorKey"
        ref="editorRef"
        v-slot="{ editor: ed, handlers }"
        :model-value="editorContent"
        content-type="markdown"
        :placeholder="{ placeholder: $t('diary.editor.slashPlaceholder'), mode: 'firstLine' }"
        :image="{ inline: true }"
        :mention="false"
        :starter-kit="{ underline: false }"
        :extensions="diaryEditorExtensions"
        :handlers="editorHandlers"
        class="relative flex-1 min-h-0 flex flex-col overflow-y-auto custom-scrollbar"
        :ui="{ content: 'flex-1', base: 'min-h-full px-1 py-2 lg:px-16 *:my-3 text-sm [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_img]:max-h-96' }"
        @update:model-value="onEditorUpdate"
      >
        <!-- 글자를 고르면 뜨는 도구 -->
        <UEditorToolbar
          :editor="ed"
          :items="bubbleItems"
          layout="bubble"
          plugin-key="diaryBubble"
          :should-show="showBubble"
        >
          <template #link>
            <DiaryLinkPopover :editor="ed" />
          </template>
        </UEditorToolbar>
        <!-- 표 안에 있으면 뜨는 도구 -->
        <UEditorToolbar
          :editor="ed"
          :items="getTableItems(ed)"
          layout="bubble"
          plugin-key="diaryTable"
          :should-show="showTableTools"
          :get-referenced-virtual-element="() => tableElement(ed)"
          :options="{ placement: 'top-start' }"
        />
        <UEditorSuggestionMenu
          :editor="ed"
          :items="suggestionItems"
          :filter-fields="['label', 'keywords']"
          v-bind="floatingMenu"
        />
        <UEditorEmojiMenu :editor="ed" :items="emojiItems" v-bind="floatingMenu" />
        <!-- 문단 왼쪽 손잡이: 넣기 · 끌어 옮기기 · 메뉴 (마우스가 있는 넓은 화면) -->
        <UEditorDragHandle
          v-slot="{ ui, onClick }"
          :editor="ed"
          class="hidden lg:flex"
          @node-change="handleNode = $event as never"
        >
          <UButton
            icon="i-lucide-plus"
            color="neutral"
            variant="ghost"
            size="xs"
            :title="$t('diary.editor.toolbar.insertBelow')"
            :aria-label="$t('diary.editor.toolbar.insertBelow')"
            :class="ui.handle()"
            @click.stop="handlers.suggestion?.execute(ed, { pos: onClick()?.pos }).run()"
          />
          <UDropdownMenu
            v-slot="{ open }"
            :modal="false"
            :items="getHandleItems(ed)"
            :content="{ side: 'left' }"
            :ui="{ content: 'w-44' }"
            @update:open="ed.chain().setMeta('lockDragHandle', $event).run()"
          >
            <UButton
              icon="i-lucide-grip-vertical"
              color="neutral"
              variant="ghost"
              active-variant="soft"
              size="xs"
              :active="open"
              :title="$t('diary.editor.toolbar.handle')"
              :aria-label="$t('diary.editor.toolbar.handle')"
              :class="ui.handle()"
            />
          </UDropdownMenu>
        </UEditorDragHandle>
      </UEditor>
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

    <DiaryPhotoPicker
      v-model:open="isPhotoOpen"
      :events="events"
      :date="currentDate"
      @select="insertPhoto"
      @uploaded="emit('saved')"
    />
  </div>
</template>

<script setup lang="ts">
import type { Editor } from '@tiptap/core'
import { CellSelection } from '@tiptap/pm/tables'
import type { EditorCustomHandlers, EditorToolbarItem } from '@nuxt/ui'
import type { EventPhoto, Journal, TimelineEvent } from '#shared/types/domain'
import { fromEditorMarkdown, toEditorMarkdown } from '#shared/utils/editorMarkdown'
import type { ParsedDraftMarkdown } from '#shared/utils/storageFolders'
import { diaryEditorExtensions } from '~/utils/diaryEditor'
import { getDiaryEmojis } from '~/utils/diaryEmojis'

const props = defineProps<{
  journal: Partial<Journal>
  events: TimelineEvent[]
  currentDate: string
}>()

const emit = defineEmits<{
  (e: 'saved'): void
}>()

const { t, locale } = useI18n()
const emojiItems = computed(() => getDiaryEmojis(locale.value))
const notify = useNotify()
const f = useFormat()

const isSaving = ref(false)
const isSaved = ref(true)
const hasSavedRecord = ref(false)
/** 저장소의 초안을 보여 주는 중 (저장을 눌러야 일기가 됨) */
const isDraft = ref(false)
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

// ── 편집기 (UEditor)
// 편집기는 불러올 때마다 새로 만든다(editorKey). 값을 되돌려 넣지 않으므로 커서와 실행 취소 기록이 흐트러지지 않는다
const editorRef = useTemplateRef<{ editor?: Editor }>('editorRef')
const editor = computed(() => editorRef.value?.editor)
const editorKey = ref(0)
const editorContent = ref('')
const isSourceMode = ref(false)
/** 편집기가 지금 보여 주는 내용 (저장 형식). 불러온 직후의 자동 정리는 수정으로 보지 않기 위한 기준 */
let editorBaseline = ''

const resetEditor = (content: string) => {
  editorContent.value = toEditorMarkdown(content)
  editorKey.value += 1
}
watch(editor, (instance) => {
  if (instance) editorBaseline = fromEditorMarkdown(instance.getMarkdown())
}, { flush: 'sync' })

const onEditorUpdate = (value: unknown) => {
  const content = fromEditorMarkdown(String(value ?? ''))
  if (content === editorBaseline) return
  editorBaseline = content
  journalData.content = content
  markDirty()
}

const toggleSourceMode = () => {
  isSourceMode.value = !isSourceMode.value
  if (!isSourceMode.value) resetEditor(journalData.content)
}

/** 본문 끝에 마크다운 붙이기 */
const appendContent = (markdown: string) => {
  journalData.content = `${journalData.content.trimEnd()}\n\n${markdown.trim()}`.trim()
  resetEditor(journalData.content)
  markDirty()
}

// 도구 모음(늘 보임): 실행 취소 · 넣기. 서식은 글자를 고르거나 `/` 를 쳐서 바꿈
const toolbarItems = computed<EditorToolbarItem[][]>(() => {
  const label = (key: string) => t(`diary.editor.toolbar.${key}`)
  const run = (kind: string, options: Record<string, unknown> = {}) => {
    const instance = editor.value
    if (instance) editorHandlers[kind as keyof typeof editorHandlers]?.execute(instance, options as never).run()
  }
  return [
    [
      { kind: 'undo', icon: 'i-lucide-undo-2', tooltip: { text: label('undo') } },
      { kind: 'redo', icon: 'i-lucide-redo-2', tooltip: { text: label('redo') } }
    ],
    [
      { icon: 'i-lucide-image', tooltip: { text: label('photo') }, onClick: () => run('photo') },
      { icon: 'i-lucide-table', tooltip: { text: label('table') }, onClick: () => run('table') },
      { kind: 'taskList', icon: 'i-lucide-list-checks', tooltip: { text: label('taskList') } }
    ]
  ] as EditorToolbarItem[][]
})

const isPhotoOpen = ref(false)

/** `/` · `:` 메뉴는 편집 칸에 잘리지 않게 화면 위에 띄움 */
const floatingMenu = { appendTo: () => document.body, options: { strategy: 'fixed' as const } }

/** 기본 명령에 더하는 것 (`/` 메뉴의 사진 · 표 · 활동 요약) */
const editorHandlers = {
  photo: {
    canExecute: () => true,
    execute: (ed: Editor) => {
      isPhotoOpen.value = true
      return ed.chain()
    },
    isActive: () => false,
    isDisabled: undefined
  },
  table: {
    canExecute: (ed: Editor) => ed.can().insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
    execute: (ed: Editor) => ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
    isActive: (ed: Editor) => ed.isActive('table'),
    isDisabled: undefined
  },
  summary: {
    canExecute: () => true,
    execute: (ed: Editor) => {
      // 본문 끝에 붙이며 편집기를 새로 만들므로 지금 명령이 끝난 뒤에
      void nextTick(() => insertTimelineSummary())
      return ed.chain()
    },
    isActive: () => false,
    isDisabled: undefined
  }
} satisfies EditorCustomHandlers

const { suggestionItems, bubbleItems, getTableItems, handleNode, getHandleItems } = useDiaryEditorMenus(editorHandlers)

const insertPhoto = (photo: EventPhoto) => {
  const alt = (photo.caption || photo.original_name || '').replace(/[[\]\n]/g, ' ').trim()
  const instance = editor.value
  if (!instance) return
  const image = { type: 'image', attrs: { src: `/api/photos/${photo.id}`, alt } }
  const { doc, selection } = instance.state
  const { $from } = selection
  if ($from.depth === 1 && !$from.parent.content.size) {
    instance.chain().focus().insertContent(image).run()
    return
  }
  // 글 사이에 끼지 않게 지금 문단 아래에 따로. 커서를 둔 적이 없으면(맨 앞) 글 끝에
  const at = $from.depth && selection.from > 1 ? $from.after(1) : doc.content.size
  instance.chain().focus().insertContentAt(at, { type: 'paragraph', content: [image] }).run()
}

type MenuContext = { editor: Editor, view: { hasFocus: () => boolean } }
const showBubble = ({ editor: ed, view }: MenuContext) => {
  const { selection } = ed.state
  return view.hasFocus() && !selection.empty && !('node' in selection) && !(selection instanceof CellSelection)
}
const showTableTools = ({ editor: ed, view }: MenuContext) => {
  const { selection } = ed.state
  return view.hasFocus() && ed.isActive('table') && (selection.empty || selection instanceof CellSelection)
}
/** 표 도구를 커서가 아니라 표 위에 띄우기 */
const tableElement = (ed: Editor) => {
  const { node } = ed.view.domAtPos(ed.state.selection.from)
  const element = node instanceof Element ? node : node.parentElement
  return element?.closest('table') ?? null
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
    const { file } = await $fetch<{ file: 'saved' | 'none' | 'readOnly' | 'failed' }>(`/api/journal/${targetDate}`, {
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
      isDraft.value = false
      if (unchangedWhileSaving) {
        isSaved.value = true
      }
    }
    if (!silent) {
      emit('saved')
      if (file === 'readOnly' || file === 'failed') {
        notify.warning(t('diary.editor.toast.fileFailTitle'), t(`diary.editor.toast.${file === 'readOnly' ? 'fileReadOnly' : 'fileFailed'}`))
      } else {
        notify.success(
          t('diary.editor.toast.saveSuccessTitle'),
          t(`diary.editor.toast.${file === 'saved' ? 'saveSuccessWithFile' : 'saveSuccessDesc'}`, { date: targetDate })
        )
      }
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
      isSaved.value = true
    }
    loadedDate = newDate
  }
)

// 부모 컴포넌트 데이터 동기화
watch(
  () => props.journal,
  (val) => {
    // 같은 날짜를 다시 읽었을 때 쓰던 글을 덮지 않음
    if (!val || (!isSaved.value && loadedDate === (val.date || props.currentDate))) return
    clearAutoSaveTimer()
    const content = val.content || ''
    const contentChanged = content !== journalData.content || loadedDate !== props.currentDate
    journalData.title = val.title || ''
    journalData.content = content
    journalData.weather = val.weather || 'sunny'
    journalData.mood = val.mood || 'good'
    journalData.tags = val.tags || ''
    isSaved.value = true
    isDraft.value = Boolean(val.fromDraft)
    hasSavedRecord.value = val.isNew === false || Boolean(val.updated_at || val.created_at)
    loadedDate = props.currentDate
    if (contentChanged) resetEditor(content)
  },
  { immediate: true, deep: true }
)

// ── 저장소의 초안 불러오기
const { state: storageState } = useUserStorage()
const hasDraftFolder = computed(() => Boolean(storageState.value?.hasSecret && storageState.value.paths.drafts))
const isLoadingDraft = ref(false)
const loadDraft = async () => {
  const date = props.currentDate
  isLoadingDraft.value = true
  try {
    const { draft } = await $fetch<{ draft: ParsedDraftMarkdown | null }>(`/api/journal/${date}/draft`)
    if (date !== props.currentDate) return
    if (!draft) {
      notify.info(t('diary.editor.draft.none'))
      return
    }
    if (!journalData.title.trim()) journalData.title = draft.title
    if (!journalData.content.trim()) {
      journalData.weather = draft.weather
      journalData.mood = draft.mood
    }
    if (!journalData.tags.trim()) journalData.tags = draft.tags
    appendContent(draft.content)
    notify.success(t('diary.editor.draft.loaded'))
  } catch (err) {
    notify.fromError(err, t('diary.editor.draft.failed'))
  } finally {
    isLoadingDraft.value = false
  }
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

  let summaryMd = `### ${t('diary.editor.summary.placesHeading')}\n`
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

  appendContent(summaryMd)
}

const saveJournal = async (silent = false) => {
  await saveSnapshotForDate(
    loadedDate || props.currentDate,
    { ...journalData },
    silent
  )
}

/** 편집기 밖으로 나가면 바로 저장. 왼쪽 목록에서 항목을 빼거나 고칠 때 서버가 최신 본문을 고치게 함 */
const flushOnLeave = (e: FocusEvent) => {
  const root = e.currentTarget as HTMLElement
  if (isSaved.value || isSaving.value || root.contains(e.relatedTarget as Node | null)) return
  void saveJournal(true)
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

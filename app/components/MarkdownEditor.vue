<template>
  <div class="flex flex-col h-full">
    <!-- 일기 메타데이터 바 (제목, 날씨, 기분, 저장 버튼) -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-zinc-200 dark:border-zinc-800"
    >
      <!-- 제목 인풋 -->
      <div class="flex-1 min-w-[200px]">
        <input
          v-model="journalData.title"
          type="text"
          placeholder="오늘의 일기 제목을 입력하세요..."
          class="w-full font-bold text-base sm:text-lg bg-transparent border-none focus:outline-none placeholder:text-zinc-400 text-zinc-900 dark:text-zinc-50"
          @input="markDirty"
        >
      </div>

      <!-- 날씨 & 기분 선택 & 저장 -->
      <div class="flex items-center gap-2">
        <!-- 날씨 선택 -->
        <select
          v-model="journalData.weather"
          class="h-7 text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-md px-2 focus:outline-none cursor-pointer"
          @change="markDirty"
        >
          <option value="sunny">
            ☀️ 맑음
          </option>
          <option value="cloudy">
            ⛅ 구름
          </option>
          <option value="rain">
            🌧️ 비
          </option>
          <option value="snow">
            ❄️ 눈
          </option>
          <option value="windy">
            💨 바람
          </option>
        </select>

        <!-- 기분 선택 -->
        <select
          v-model="journalData.mood"
          class="h-7 text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-md px-2 focus:outline-none cursor-pointer"
          @change="markDirty"
        >
          <option value="excited">
            🤩 최고
          </option>
          <option value="good">
            😊 좋음
          </option>
          <option value="neutral">
            😐 보통
          </option>
          <option value="tired">
            🥱 피곤
          </option>
          <option value="sad">
            😢 우울
          </option>
        </select>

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
              ? '입력 중단 10분 후 자동 저장됩니다 (즉시 저장: Ctrl+S)'
              : hasSavedRecord
                ? '모든 변경사항이 저장되었습니다'
                : '내용을 입력하면 저장할 수 있습니다'
          "
          @click="saveJournal(false)"
        >
          {{ isSaving ? "저장 중..." : isSaved && hasSavedRecord ? "저장됨" : "저장" }}
        </UButton>
      </div>
    </div>

    <!-- 에디터 툴바 & 뷰 모드 전환 -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 py-1.5 mb-2 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl px-2.5 border border-zinc-200/70 dark:border-zinc-800 text-xs"
    >
      <!-- 텍스트 서식 툴바 -->
      <div class="flex items-center gap-1">
        <button
          class="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded"
          title="제목 (H2)"
          @click="insertText('## ')"
        >
          <UIcon name="i-lucide-heading" class="text-sm" />
        </button>
        <button
          class="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded"
          title="굵게"
          @click="insertText('**굵게**')"
        >
          <UIcon name="i-lucide-bold" class="text-sm" />
        </button>
        <button
          class="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded"
          title="기울임"
          @click="insertText('*기울임*')"
        >
          <UIcon name="i-lucide-italic" class="text-sm" />
        </button>
        <button
          class="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded"
          title="목록"
          @click="insertText('- ')"
        >
          <UIcon name="i-lucide-list" class="text-sm" />
        </button>
        <button
          class="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded"
          title="인라인 코드"
          @click="insertText('`코드`')"
        >
          <UIcon name="i-lucide-code" class="text-sm" />
        </button>
        <span class="w-px h-4 bg-zinc-200 dark:bg-zinc-700 mx-1" />

        <!-- 🌟 타임라인 활동 요약 삽입 버튼 -->
        <UButton
          size="xs"
          color="amber"
          variant="subtle"
          icon="i-lucide-sparkles"
          title="오늘 방문 장소와 지출 목록을 마크다운 표로 자동 삽입"
          @click="insertTimelineSummary"
        >
          활동 요약 삽입
        </UButton>
      </div>

      <!-- 뷰 모드 전환 (Split / Editor / Preview) -->
      <div
        class="flex items-center gap-1 bg-zinc-200/70 dark:bg-zinc-700/60 p-0.5 rounded-lg text-[11px]"
      >
        <button
          :class="[
            'px-2 py-0.5 rounded-md font-medium transition-colors',
            viewMode === 'split'
              ? 'bg-white dark:bg-zinc-900 shadow-xs text-primary-700 dark:text-primary-400'
              : 'text-zinc-500 hover:text-zinc-800'
          ]"
          @click="viewMode = 'split'"
        >
          분할
        </button>
        <button
          :class="[
            'px-2 py-0.5 rounded-md font-medium transition-colors',
            viewMode === 'editor'
              ? 'bg-white dark:bg-zinc-900 shadow-xs text-primary-700 dark:text-primary-400'
              : 'text-zinc-500 hover:text-zinc-800'
          ]"
          @click="viewMode = 'editor'"
        >
          편집기
        </button>
        <button
          :class="[
            'px-2 py-0.5 rounded-md font-medium transition-colors',
            viewMode === 'preview'
              ? 'bg-white dark:bg-zinc-900 shadow-xs text-primary-700 dark:text-primary-400'
              : 'text-zinc-500 hover:text-zinc-800'
          ]"
          @click="viewMode = 'preview'"
        >
          미리보기
        </button>
      </div>
    </div>

    <!-- 에디터 및 미리보기 영역 -->
    <div
      class="flex-1 min-h-0 grid gap-3"
      :class="
        viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
      "
    >
      <!-- 편집기 텍스트영역 -->
      <div
        v-show="viewMode === 'split' || viewMode === 'editor'"
        class="flex flex-col min-h-0 h-full"
      >
        <textarea
          ref="textareaRef"
          v-model="journalData.content"
          placeholder="오늘 어떤 일들이 있었나요? 생각과 감정을 마크다운으로 자유롭게 적어보세요..."
          class="flex-1 min-h-0 w-full p-3 font-mono text-sm leading-relaxed bg-zinc-50/50 dark:bg-zinc-800/30 border border-zinc-200/80 dark:border-zinc-800 rounded-xl focus:ring-2 focus:ring-primary-500 focus:outline-none resize-none overflow-y-auto custom-scrollbar"
          @input="markDirty"
          @keydown.ctrl.s.prevent="saveJournal(false)"
        />
      </div>

      <!-- 마크다운 실시간 미리보기 -->
      <div
        v-show="viewMode === 'split' || viewMode === 'preview'"
        class="flex-1 min-h-0 p-4 bg-zinc-50/50 dark:bg-zinc-800/20 border border-zinc-200/80 dark:border-zinc-800 rounded-xl overflow-y-auto custom-scrollbar"
      >
        <div
          v-if="renderedMarkdown"
          class="doc-markdown text-sm max-w-none"
          v-html="renderedMarkdown"
        />
        <div
          v-else
          class="text-xs text-zinc-500 dark:text-zinc-400 italic py-8 text-center"
        >
          작성된 내용이 실시간으로 여기에 렌더링됩니다.
        </div>
      </div>
    </div>

    <!-- 하단 태그 입력 영역 -->
    <div
      class="pt-3 mt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-2 text-xs"
    >
      <UIcon
        name="i-lucide-tag"
        class="text-zinc-500 dark:text-zinc-400 text-sm"
      />
      <input
        v-model="journalData.tags"
        type="text"
        placeholder="태그 입력 (쉼표로 구분, 예: 일상, 독서, 카페)"
        class="flex-1 bg-transparent border-none focus:outline-none text-zinc-600 dark:text-zinc-300 placeholder:text-zinc-400"
        @input="markDirty"
      >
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

const { notifySuccess, notifyWarning, notifyError } = useAppFeedback()

const viewMode = ref<'split' | 'editor' | 'preview'>('split')
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const isSaving = ref(false)
const isSaved = ref(true)
const hasSavedRecord = ref(false)
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null
let loadedDate = props.currentDate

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
      notifySuccess('일기 저장 완료', `${targetDate} 일기가 저장되었습니다.`)
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '알 수 없는 오류'
    notifyError('일기 저장 실패', msg)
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
  if (!textareaRef.value) return
  const el = textareaRef.value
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
    notifyWarning('타임라인 없음', '오늘 등록된 타임라인 이벤트가 없습니다.')
    return
  }

  const places = props.events.filter(e => e.category === 'location')
  const expenses = props.events.filter(e => e.amount)
  const totalExpense = expenses.reduce(
    (acc, curr) => acc + (curr.amount || 0),
    0
  )

  let summaryMd = `\n\n### 📍 오늘의 방문 장소\n`
  if (places.length > 0) {
    places.forEach((p) => {
      const time = p.timestamp.includes('T')
        ? p.timestamp.split('T')[1].substring(0, 5)
        : p.timestamp
      summaryMd += `- **${time}** ${p.title}\n`
    })
  } else {
    summaryMd += `- 특별한 장소 방문 기록 없음\n`
  }

  summaryMd += `\n### 💳 오늘의 지출 (${totalExpense.toLocaleString()}원)\n`
  if (expenses.length > 0) {
    summaryMd += `| 시간 | 내용 | 금액 |\n| :--- | :--- | :--- |\n`
    expenses.forEach((e) => {
      const time = e.timestamp.includes('T')
        ? e.timestamp.split('T')[1].substring(0, 5)
        : e.timestamp
      summaryMd += `| ${time} | ${e.title} | ${(e.amount ?? 0).toLocaleString()}원 |\n`
    })
  } else {
    summaryMd += `- 지출 기록 없음\n`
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

<template>
  <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col h-full">
    <!-- 일기 메타데이터 바 (제목, 날씨, 기분, 저장 버튼) -->
    <div class="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
      <!-- 제목 인풋 -->
      <div class="flex-1 min-w-[200px]">
        <input
          type="text"
          v-model="journalData.title"
          @input="markDirty"
          placeholder="오늘의 일기 제목을 입력하세요..."
          class="w-full font-bold text-base sm:text-lg bg-transparent border-none focus:outline-none placeholder:text-slate-400 text-slate-900 dark:text-slate-50"
        />
      </div>

      <!-- 날씨 & 기분 선택 & 저장 -->
      <div class="flex items-center gap-2">
        <!-- 날씨 선택 -->
        <select
          v-model="journalData.weather"
          @change="markDirty"
          class="text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 focus:outline-none cursor-pointer"
        >
          <option value="sunny">☀️ 맑음</option>
          <option value="cloudy">⛅ 구름</option>
          <option value="rain">🌧️ 비</option>
          <option value="snow">❄️ 눈</option>
          <option value="windy">💨 바람</option>
        </select>

        <!-- 기분 선택 -->
        <select
          v-model="journalData.mood"
          @change="markDirty"
          class="text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 focus:outline-none cursor-pointer"
        >
          <option value="excited">🤩 최고</option>
          <option value="good">😊 좋음</option>
          <option value="neutral">😐 보통</option>
          <option value="tired">🥱 피곤</option>
          <option value="sad">😢 우울</option>
        </select>

        <!-- 저장 버튼 -->
        <UButton
          color="primary"
          size="sm"
          icon="i-lucide-save"
          :loading="isSaving"
          @click="saveJournal(false)"
          :title="isSaved ? '모든 변경사항이 저장되었습니다 (Ctrl+S)' : '2초 후 자동 저장됩니다 (즉시 저장: Ctrl+S)'"
        >
          {{ isSaving ? '저장 중...' : isSaved ? '저장됨' : '저장 (자동대기)' }}
        </UButton>
      </div>
    </div>

    <!-- 에디터 툴바 & 뷰 모드 전환 -->
    <div class="flex flex-wrap items-center justify-between gap-2 py-1.5 mb-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl px-2.5 border border-slate-200/70 dark:border-slate-800 text-xs">
      <!-- 텍스트 서식 툴바 -->
      <div class="flex items-center gap-1">
        <button @click="insertText('## ')" class="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded" title="제목 (H2)">
          <UIcon name="i-lucide-heading" class="text-sm" />
        </button>
        <button @click="insertText('**굵게**')" class="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded" title="굵게">
          <UIcon name="i-lucide-bold" class="text-sm" />
        </button>
        <button @click="insertText('*기울임*')" class="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded" title="기울임">
          <UIcon name="i-lucide-italic" class="text-sm" />
        </button>
        <button @click="insertText('- ')" class="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded" title="목록">
          <UIcon name="i-lucide-list" class="text-sm" />
        </button>
        <button @click="insertText('`코드`')" class="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded" title="인라인 코드">
          <UIcon name="i-lucide-code" class="text-sm" />
        </button>
        <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1"></span>

        <!-- 🌟 타임라인 활동 요약 삽입 버튼 -->
        <UButton
          size="xs"
          color="amber"
          variant="subtle"
          icon="i-lucide-sparkles"
          @click="insertTimelineSummary"
          title="오늘 방문 장소와 지출 목록을 마크다운 표로 자동 삽입"
        >
          활동 요약 삽입
        </UButton>
      </div>

      <!-- 뷰 모드 전환 (Split / Editor / Preview) -->
      <div class="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-700/60 p-0.5 rounded-lg text-[11px]">
        <button
          @click="viewMode = 'split'"
          :class="['px-2 py-0.5 rounded-md font-medium transition-colors', viewMode === 'split' ? 'bg-white dark:bg-slate-900 shadow-xs text-primary-600 dark:text-primary-400' : 'text-slate-500 hover:text-slate-800']"
        >
          분할
        </button>
        <button
          @click="viewMode = 'editor'"
          :class="['px-2 py-0.5 rounded-md font-medium transition-colors', viewMode === 'editor' ? 'bg-white dark:bg-slate-900 shadow-xs text-primary-600 dark:text-primary-400' : 'text-slate-500 hover:text-slate-800']"
        >
          편집기
        </button>
        <button
          @click="viewMode = 'preview'"
          :class="['px-2 py-0.5 rounded-md font-medium transition-colors', viewMode === 'preview' ? 'bg-white dark:bg-slate-900 shadow-xs text-primary-600 dark:text-primary-400' : 'text-slate-500 hover:text-slate-800']"
        >
          미리보기
        </button>
      </div>
    </div>

    <!-- 에디터 및 미리보기 영역 -->
    <div class="flex-1 min-h-0 grid gap-3" :class="viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'">
      <!-- 편집기 텍스트영역 -->
      <div v-show="viewMode === 'split' || viewMode === 'editor'" class="flex flex-col min-h-0 h-full">
        <textarea
          ref="textareaRef"
          v-model="journalData.content"
          placeholder="오늘 어떤 일들이 있었나요? 생각과 감정을 마크다운으로 자유롭게 적어보세요..."
          @input="markDirty"
          @keydown.ctrl.s.prevent="saveJournal(false)"
          class="flex-1 min-h-0 w-full p-3 font-mono text-sm leading-relaxed bg-slate-50/50 dark:bg-slate-800/30 border border-slate-200/80 dark:border-slate-800 rounded-xl focus:ring-2 focus:ring-primary-500 focus:outline-none resize-none overflow-y-auto custom-scrollbar"
        ></textarea>
      </div>

      <!-- 마크다운 실시간 미리보기 -->
      <div
        v-show="viewMode === 'split' || viewMode === 'preview'"
        class="flex-1 min-h-0 p-4 bg-slate-50/50 dark:bg-slate-800/20 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-y-auto custom-scrollbar"
      >
        <div
          v-if="renderedMarkdown"
          class="prose prose-sm dark:prose-invert max-w-none prose-headings:font-bold prose-a:text-primary-500"
          v-html="renderedMarkdown"
        ></div>
        <div v-else class="text-xs text-slate-400 italic py-8 text-center">
          작성된 내용이 실시간으로 여기에 렌더링됩니다.
        </div>
      </div>
    </div>

    <!-- 하단 태그 입력 영역 -->
    <div class="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs">
      <UIcon name="i-lucide-tag" class="text-slate-400 text-sm" />
      <input
        type="text"
        v-model="journalData.tags"
        @input="markDirty"
        placeholder="태그 입력 (쉼표로 구분, 예: 일상, 독서, 카페)"
        class="flex-1 bg-transparent border-none focus:outline-none text-slate-600 dark:text-slate-300 placeholder:text-slate-400"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import MarkdownIt from 'markdown-it';
import type { Journal, TimelineEvent } from '#shared/types/domain';

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true
});

const props = defineProps<{
  journal: Partial<Journal>;
  events: TimelineEvent[];
  currentDate: string;
}>();

const emit = defineEmits<{
  (e: 'saved'): void;
}>();

const { notifySuccess, notifyWarning, notifyError } = useAppFeedback();

const viewMode = ref<'split' | 'editor' | 'preview'>('split');
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const isSaving = ref(false);
const isSaved = ref(true);
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
let loadedDate = props.currentDate;

const journalData = reactive({
  title: '',
  content: '',
  weather: 'sunny',
  mood: 'good',
  tags: ''
});

const clearAutoSaveTimer = () => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
};

const scheduleAutoSave = () => {
  clearAutoSaveTimer();
  autoSaveTimer = setTimeout(() => {
    if (!isSaved.value && !isSaving.value) {
      saveJournal(true);
    }
  }, 2000);
};

const markDirty = () => {
  isSaved.value = false;
  scheduleAutoSave();
};

const saveSnapshotForDate = async (targetDate: string, snapshot: typeof journalData, silent: boolean) => {
  if (!targetDate) return;
  isSaving.value = true;
  clearAutoSaveTimer();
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
    });
    if (targetDate === props.currentDate) {
      isSaved.value = true;
    }
    emit('saved');
    if (!silent) {
      notifySuccess('일기 저장 완료', `${targetDate} 일기가 저장되었습니다.`);
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '알 수 없는 오류';
    notifyError('일기 저장 실패', msg);
  } finally {
    isSaving.value = false;
  }
};

// 날짜 이동 시 미저장 내용이 있으면 이전 날짜로 즉시 자동 플러시
watch(() => props.currentDate, (newDate, oldDate) => {
  if (oldDate && newDate !== oldDate && !isSaved.value) {
    const snapshot = { ...journalData };
    clearAutoSaveTimer();
    void saveSnapshotForDate(oldDate, snapshot, true);
  }
  loadedDate = newDate;
});

// 부모 컴포넌트 데이터 동기화
watch(() => props.journal, (val) => {
  if (val) {
    clearAutoSaveTimer();
    journalData.title = val.title || '';
    journalData.content = val.content || '';
    journalData.weather = val.weather || 'sunny';
    journalData.mood = val.mood || 'good';
    journalData.tags = val.tags || '';
    isSaved.value = true;
    loadedDate = props.currentDate;
  }
}, { immediate: true, deep: true });

const renderedMarkdown = computed(() => {
  if (!journalData.content) return '';
  return md.render(journalData.content);
});

const insertText = (snippet: string) => {
  if (!textareaRef.value) return;
  const el = textareaRef.value;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const text = el.value;
  el.value = text.substring(0, start) + snippet + text.substring(end);
  journalData.content = el.value;
  markDirty();
  nextTick(() => {
    el.focus();
    el.selectionStart = el.selectionEnd = start + snippet.length;
  });
};

const insertTimelineSummary = () => {
  if (props.events.length === 0) {
    notifyWarning('타임라인 없음', '오늘 등록된 타임라인 이벤트가 없습니다.');
    return;
  }

  const places = props.events.filter(e => e.category === 'location');
  const expenses = props.events.filter(e => e.amount);
  const totalExpense = expenses.reduce((acc, curr) => acc + (curr.amount || 0), 0);

  let summaryMd = `\n\n### 📍 오늘의 방문 장소\n`;
  if (places.length > 0) {
    places.forEach(p => {
      const time = p.timestamp.includes('T') ? p.timestamp.split('T')[1].substring(0, 5) : p.timestamp;
      summaryMd += `- **${time}** ${p.title}\n`;
    });
  } else {
    summaryMd += `- 특별한 장소 방문 기록 없음\n`;
  }

  summaryMd += `\n### 💳 오늘의 지출 (${totalExpense.toLocaleString()}원)\n`;
  if (expenses.length > 0) {
    summaryMd += `| 시간 | 내용 | 금액 |\n| :--- | :--- | :--- |\n`;
    expenses.forEach(e => {
      const time = e.timestamp.includes('T') ? e.timestamp.split('T')[1].substring(0, 5) : e.timestamp;
      summaryMd += `| ${time} | ${e.title} | ${(e.amount ?? 0).toLocaleString()}원 |\n`;
    });
  } else {
    summaryMd += `- 지출 기록 없음\n`;
  }
  summaryMd += `\n`;

  journalData.content = (journalData.content || '').trimEnd() + summaryMd;
  markDirty();
};

const saveJournal = async (silent = false) => {
  await saveSnapshotForDate(loadedDate || props.currentDate, { ...journalData }, silent);
};

const handleBeforeUnload = (e: BeforeUnloadEvent) => {
  if (!isSaved.value) {
    e.preventDefault();
    e.returnValue = '';
  }
};

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload);
});

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload);
  if (!isSaved.value && loadedDate) {
    const snapshot = { ...journalData };
    clearAutoSaveTimer();
    void saveSnapshotForDate(loadedDate, snapshot, true);
  } else {
    clearAutoSaveTimer();
  }
});
</script>

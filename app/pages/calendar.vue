<template>
  <div class="p-3 sm:p-5 lg:p-6 space-y-6 max-w-7xl mx-auto">
    <!-- 캘린더 상단 네비게이션 및 월간 통계 바 -->
    <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <!-- 연/월 이동 컨트롤 -->
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-xl bg-primary-50 dark:bg-primary-950/70 text-primary-700 dark:text-primary-400 flex items-center justify-center">
            <UIcon name="i-lucide-calendar" class="text-xl" />
          </div>
          <div>
            <h1 class="text-xl sm:text-2xl font-bold tracking-tight">
              {{ monthTitle }}
            </h1>
            <p class="text-xs text-zinc-500 dark:text-zinc-400">날짜별 일기, 지출 내역, 활동 기록 한눈에 보기</p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <UButton
            icon="i-lucide-chevron-left"
            color="neutral"
            variant="subtle"
            size="sm"
            @click="prevMonth"
            title="이전 달"
          />
          <UButton
            color="primary"
            variant="subtle"
            size="sm"
            @click="goCurrentMonth"
          >
            이번 달
          </UButton>
          <UButton
            icon="i-lucide-chevron-right"
            color="neutral"
            variant="subtle"
            size="sm"
            @click="nextMonth"
            title="다음 달"
          />
        </div>
      </div>

      <!-- 이번 달 통계 요약 카드 3종 -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs">
        <div class="flex items-center gap-3 p-3 rounded-xl bg-primary-50/60 dark:bg-primary-950/30 border border-primary-100 dark:border-primary-900/40">
          <div class="w-8 h-8 rounded-lg bg-primary-500 text-white flex items-center justify-center shrink-0">
            <UIcon name="i-lucide-book-marked" class="text-base" />
          </div>
          <div>
            <p class="text-zinc-500 dark:text-zinc-400 font-medium">일기 작성 일수</p>
            <p class="text-base font-bold text-primary-700 dark:text-primary-400">
              {{ monthStats.journalDays }}일 <span class="text-[11px] font-normal text-zinc-500 dark:text-zinc-400">/ {{ daysInMonth }}일</span>
            </p>
          </div>
        </div>

        <div class="flex items-center gap-3 p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40">
          <div class="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
            <UIcon name="i-lucide-wallet" class="text-base" />
          </div>
          <div>
            <p class="text-zinc-500 dark:text-zinc-400 font-medium">월 총 지출 합계</p>
            <p class="text-base font-bold text-amber-700 dark:text-amber-300">
              {{ monthStats.totalExpense.toLocaleString() }}원
            </p>
          </div>
        </div>

        <div class="flex items-center gap-3 p-3 rounded-xl bg-gof-50/60 dark:bg-gof-900/30 border border-gof-100 dark:border-gof-700/40">
          <div class="w-8 h-8 rounded-lg bg-gof-500 text-white flex items-center justify-center shrink-0">
            <UIcon name="i-lucide-activity" class="text-base" />
          </div>
          <div>
            <p class="text-zinc-500 dark:text-zinc-400 font-medium">총 타임라인 이벤트</p>
            <p class="text-base font-bold text-gof-700 dark:text-gof-300">
              {{ monthStats.totalEvents }}건 기록
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- 월간 캘린더 전체 보기 그리드 -->
    <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm overflow-hidden">
      <!-- 요일 헤더 (일 ~ 토) -->
      <div class="grid grid-cols-7 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/50 text-center py-2.5 text-xs font-semibold">
        <span class="text-rose-500">일</span>
        <span class="text-zinc-600 dark:text-zinc-300">월</span>
        <span class="text-zinc-600 dark:text-zinc-300">화</span>
        <span class="text-zinc-600 dark:text-zinc-300">수</span>
        <span class="text-zinc-600 dark:text-zinc-300">목</span>
        <span class="text-zinc-600 dark:text-zinc-300">금</span>
        <span class="text-gof-600 dark:text-gof-300">토</span>
      </div>

      <!-- 날짜 셀 그리드 (7x5 또는 7x6) -->
      <div class="grid grid-cols-7 divide-x divide-y divide-zinc-100 dark:divide-zinc-800">
        <div
          v-for="cell in calendarGrid"
          :key="cell.date"
          @click="openDay(cell.date)"
          :class="[
            'min-h-[110px] sm:min-h-[135px] p-2 sm:p-2.5 flex flex-col justify-between transition-all cursor-pointer group',
            cell.isCurrentMonth
              ? 'bg-white dark:bg-zinc-900 hover:bg-zinc-50/90 dark:hover:bg-zinc-800/60'
              : 'bg-zinc-50/40 dark:bg-zinc-950/40 text-zinc-300 dark:text-zinc-600 opacity-60 hover:opacity-100',
            cell.isToday ? 'ring-2 ring-inset ring-primary-500 bg-primary-50/20 dark:bg-primary-950/20' : ''
          ]"
        >
          <!-- 날짜 숫자 및 오늘/기분 뱃지 -->
          <div class="flex items-center justify-between">
            <span
              :class="[
                'text-xs font-bold rounded-md px-1.5 py-0.5 inline-block',
                cell.isToday
                  ? 'bg-primary-500 text-white'
                  : (cell.dayOfWeek === 0 ? 'text-rose-500' : (cell.dayOfWeek === 6 ? 'text-gof-600 dark:text-gof-300' : 'text-zinc-700 dark:text-zinc-200'))
              ]"
            >
              {{ cell.dayNumber }}
            </span>

            <span v-if="cell.isToday" class="text-[10px] font-bold text-primary-700 dark:text-primary-400">
              오늘
            </span>
          </div>

          <!-- 셀 내부 데이터 배지 목록 (일기작성됨, 결제금액, 이벤트 건수) -->
          <div class="space-y-1 my-1.5 flex-1 flex flex-col justify-center">
            <!-- 1. 일기 작성 상태 -->
            <div
              v-if="cell.summary?.has_content"
              class="flex items-center gap-1 text-[10px] sm:text-[11px] font-medium px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 border border-primary-200/80 dark:border-primary-800 truncate"
              :title="cell.summary.title || '일기 작성됨'"
            >
              <UIcon name="i-lucide-check-circle" class="shrink-0 text-xs" />
              <span class="truncate">{{ cell.summary.title || '일기 작성됨' }}</span>
            </div>

            <!-- 2. 결제 금액 합계 -->
            <div
              v-if="cell.summary && cell.summary.total_expense > 0"
              class="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 truncate"
            >
              <UIcon name="i-lucide-credit-card" class="shrink-0 text-xs" />
              <span>{{ cell.summary.total_expense.toLocaleString() }}원</span>
            </div>

            <!-- 3. 타임라인 이벤트 건수 -->
            <div
              v-if="cell.summary && cell.summary.event_count > 0"
              class="flex items-center gap-1 text-[10px] sm:text-[11px] font-medium px-1.5 py-0.5 rounded bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border border-gof-200/80 dark:border-gof-700 truncate"
            >
              <UIcon name="i-lucide-clock" class="shrink-0 text-xs" />
              <span>이벤트 {{ cell.summary.event_count }}건</span>
            </div>
          </div>

          <!-- 호버 시 안내 힌트 -->
          <div class="text-[9px] text-zinc-500 dark:text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity text-right">
            클릭하여 보기 →
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import 'dayjs/locale/ko';

dayjs.locale('ko');

definePageMeta({
  panels: {
    left: { open: true },
    right: false
  }
});

const router = useRouter();
const { selectedDate, setDate } = useSelectedDate();

// 기준 월 상태: 공통 선택 날짜의 연/월과 자동 동기화
const currentMonth = ref(dayjs(selectedDate.value).format('YYYY-MM'));

watch(selectedDate, (newDate) => {
  const month = dayjs(newDate).format('YYYY-MM');
  if (month !== currentMonth.value) {
    currentMonth.value = month;
  }
});

// 요약 데이터 조회
const { data: summaryData, refresh } = await useFetch<{ summary: any[] }>('/api/calendar/summary');

const summaryMap = computed(() => {
  const map = new Map<string, any>();
  if (summaryData.value?.summary) {
    for (const item of summaryData.value.summary) {
      map.set(item.date, item);
    }
  }
  return map;
});

const monthTitle = computed(() => {
  return dayjs(currentMonth.value).format('YYYY년 M월');
});

const daysInMonth = computed(() => {
  return dayjs(currentMonth.value).daysInMonth();
});

// 월별 통계 계산 (일기 쓴 날수, 총 지출, 총 이벤트)
const monthStats = computed(() => {
  let journalDays = 0;
  let totalExpense = 0;
  let totalEvents = 0;

  const prefix = currentMonth.value; // e.g. "2026-09"

  if (summaryData.value?.summary) {
    for (const item of summaryData.value.summary) {
      if (item.date.startsWith(prefix)) {
        if (item.has_content) journalDays++;
        if (item.total_expense) totalExpense += item.total_expense;
        if (item.event_count) totalEvents += item.event_count;
      }
    }
  }

  return { journalDays, totalExpense, totalEvents };
});

// 캘린더 그리드 셀 생성 (패딩 포함 7x5 또는 7x6)
const calendarGrid = computed(() => {
  const startOfMonth = dayjs(currentMonth.value).startOf('month');
  const endOfMonth = dayjs(currentMonth.value).endOf('month');

  const startDayOfWeek = startOfMonth.day(); // 0(일) ~ 6(토)
  const daysInCurMonth = startOfMonth.daysInMonth();

  const cells = [];
  const todayStr = dayjs().format('YYYY-MM-DD');

  // 이전 달 남은 날짜 채우기
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const d = startOfMonth.subtract(i + 1, 'day');
    const dateStr = d.format('YYYY-MM-DD');
    cells.push({
      date: dateStr,
      dayNumber: d.date(),
      dayOfWeek: d.day(),
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr)
    });
  }

  // 현재 달 날짜들
  for (let i = 1; i <= daysInCurMonth; i++) {
    const d = startOfMonth.date(i);
    const dateStr = d.format('YYYY-MM-DD');
    cells.push({
      date: dateStr,
      dayNumber: i,
      dayOfWeek: d.day(),
      isCurrentMonth: true,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr)
    });
  }

  // 다음 달 앞쪽 날짜 채우기 (7의 배수 맞추기)
  const remaining = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= remaining; i++) {
    const d = endOfMonth.add(i, 'day');
    const dateStr = d.format('YYYY-MM-DD');
    cells.push({
      date: dateStr,
      dayNumber: d.date(),
      dayOfWeek: d.day(),
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr)
    });
  }

  return cells;
});

const prevMonth = () => {
  currentMonth.value = dayjs(currentMonth.value).subtract(1, 'month').format('YYYY-MM');
};

const nextMonth = () => {
  currentMonth.value = dayjs(currentMonth.value).add(1, 'month').format('YYYY-MM');
};

const goCurrentMonth = () => {
  currentMonth.value = dayjs().format('YYYY-MM');
};

const openDay = (dateStr: string) => {
  setDate(dateStr);
  router.push(`/?date=${dateStr}`);
};

onMounted(() => {
  refresh();
});
</script>

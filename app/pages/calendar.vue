<template>
  <div class="h-full flex flex-col p-2 lg:p-5 max-w-7xl mx-auto gap-2">
    <div class="shrink-0 flex flex-wrap items-center justify-between gap-4">
      <h3 class="text-lg lg:text-xl font-bold tracking-tight">
        {{ monthTitle }}
      </h3>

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

    <!-- 월간 캘린더 전체 보기 그리드 -->
    <div
      class="flex-1 min-h-0 flex flex-col bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm overflow-hidden"
    >
      <!-- 요일 헤더 (일 ~ 토) -->
      <div
        class="shrink-0 grid grid-cols-7 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/50 text-center py-1.5 lg:py-2 text-xs lg:text-sm font-semibold"
      >
        <span class="text-rose-500">일</span>
        <span class="text-zinc-600 dark:text-zinc-300">월</span>
        <span class="text-zinc-600 dark:text-zinc-300">화</span>
        <span class="text-zinc-600 dark:text-zinc-300">수</span>
        <span class="text-zinc-600 dark:text-zinc-300">목</span>
        <span class="text-zinc-600 dark:text-zinc-300">금</span>
        <span class="text-rose-500">토</span>
      </div>

      <!-- 날짜 셀 그리드 (7x5 또는 7x6) -->
      <div
        class="flex-1 min-h-0 auto-rows-fr grid grid-cols-7 divide-x divide-y divide-zinc-100 dark:divide-zinc-800"
      >
        <div
          v-for="cell in calendarGrid"
          :key="cell.date"
          @click="openDay(cell.date)"
          :class="[
            'min-w-0 min-h-0 overflow-hidden p-1 lg:p-2.5 flex flex-col justify-between transition-all cursor-pointer group',
            cell.isCurrentMonth
              ? 'bg-white dark:bg-zinc-900 hover:bg-zinc-50/90 dark:hover:bg-zinc-800/60'
              : 'bg-zinc-50/40 dark:bg-zinc-950/40 text-zinc-300 dark:text-zinc-600 opacity-60 hover:opacity-100',
            cell.isToday
              ? 'ring-2 ring-inset ring-primary-500 bg-primary-50/20 dark:bg-primary-950/20'
              : '',
          ]"
        >
          <!-- 날짜 숫자 및 오늘 표시 -->
          <div class="flex items-center justify-center lg:justify-between">
            <span
              :class="[
                'text-xs font-bold rounded-md px-1.5 py-0.5 inline-block leading-none',
                cell.isToday
                  ? 'bg-primary-500 text-white'
                  : cell.dayOfWeek === 0 || cell.dayOfWeek === 6
                    ? 'text-rose-500'
                    : 'text-zinc-700 dark:text-zinc-200',
              ]"
            >
              {{ cell.dayNumber }}
            </span>
          </div>

          <!-- 모바일(< lg): 잘림 없는 세로(flex-col) 컴팩트 아이콘·건수 배지 -->
          <div
            v-if="
              cell.summary &&
              (cell.summary.has_content ||
                cell.summary.total_expense > 0 ||
                cell.summary.event_count > 0)
            "
            class="flex lg:hidden flex-1 flex-col items-center justify-center gap-0.5 pt-0.5"
          >
            <span
              v-if="cell.summary.has_content"
              class="inline-flex items-center justify-center h-4 px-1.5 rounded bg-primary-100 dark:bg-primary-950/80 text-primary-700 dark:text-primary-400"
              :title="cell.summary.title || '일기 작성됨'"
            >
              <UIcon name="i-lucide-book-check" class="size-3" />
            </span>

            <span
              v-if="cell.summary.total_expense > 0"
              class="inline-flex items-center justify-center h-4 px-1.5 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300"
              :title="`${cell.summary.total_expense.toLocaleString()}원`"
            >
              <UIcon name="i-lucide-credit-card" class="size-3" />
            </span>

            <span
              v-if="cell.summary.event_count > 0"
              class="inline-flex items-center justify-center gap-0.5 h-4 px-1.5 rounded bg-gof-100 dark:bg-gof-900/80 text-gof-700 dark:text-gof-200 text-[9px] font-bold leading-none tabular-nums"
              :title="`이벤트 ${cell.summary.event_count}건`"
            >
              <UIcon name="i-lucide-clock" class="size-2.5 shrink-0" />
              <span>{{ cell.summary.event_count }}</span>
            </span>
          </div>

          <!-- 데스크톱(lg 이상): 상세 텍스트 배지 목록 -->
          <div
            class="hidden lg:flex flex-1 flex-col justify-center gap-1 my-1.5"
          >
            <!-- 1. 일기 작성 상태 -->
            <div
              v-if="cell.summary?.has_content"
              class="flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 border border-primary-200/80 dark:border-primary-800 truncate"
              :title="cell.summary.title || '일기 작성됨'"
            >
              <UIcon name="i-lucide-check-circle" class="shrink-0 text-xs" />
              <span class="truncate">{{
                cell.summary.title || "일기 작성됨"
              }}</span>
            </div>

            <!-- 2. 결제 금액 합계 -->
            <div
              v-if="cell.summary && cell.summary.total_expense > 0"
              class="flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 truncate"
            >
              <UIcon name="i-lucide-credit-card" class="shrink-0 text-xs" />
              <span class="truncate"
                >{{ cell.summary.total_expense.toLocaleString() }}원</span
              >
            </div>

            <!-- 3. 타임라인 이벤트 건수 -->
            <div
              v-if="cell.summary && cell.summary.event_count > 0"
              class="flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded bg-gof-50 dark:bg-gof-900/60 text-gof-700 dark:text-gof-300 border border-gof-200/80 dark:border-gof-700 truncate"
            >
              <UIcon name="i-lucide-clock" class="shrink-0 text-xs" />
              <span class="truncate"
                >이벤트 {{ cell.summary.event_count }}건</span
              >
            </div>
          </div>

          <!-- 호버 시 안내 힌트 (데스크톱 전용) -->
          <div
            class="hidden lg:block text-[9px] text-zinc-500 dark:text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity text-right"
          >
            클릭하여 보기 →
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from "dayjs";
import "dayjs/locale/ko";

dayjs.locale("ko");

definePageMeta({
  panels: {
    // left: { open: true },
    left: false,
    right: false,
  },
});

const router = useRouter();
const { selectedDate, setDate } = useSelectedDate();

// 기준 월 상태: 공통 선택 날짜의 연/월과 자동 동기화
const currentMonth = ref(dayjs(selectedDate.value).format("YYYY-MM"));

watch(selectedDate, (newDate) => {
  const month = dayjs(newDate).format("YYYY-MM");
  if (month !== currentMonth.value) {
    currentMonth.value = month;
  }
});

// 요약 데이터 조회 (비차단)
const { data: summaryData } = useLazyFetch<{ summary: any[] }>(
  "/api/calendar/summary",
);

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
  return dayjs(currentMonth.value).format("YYYY년 M월");
});

// 캘린더 그리드 셀 생성 (패딩 포함 7x5 또는 7x6)
const calendarGrid = computed(() => {
  const startOfMonth = dayjs(currentMonth.value).startOf("month");
  const endOfMonth = dayjs(currentMonth.value).endOf("month");

  const startDayOfWeek = startOfMonth.day(); // 0(일) ~ 6(토)
  const daysInCurMonth = startOfMonth.daysInMonth();

  const cells = [];
  const todayStr = dayjs().format("YYYY-MM-DD");

  // 이전 달 남은 날짜 채우기
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const d = startOfMonth.subtract(i + 1, "day");
    const dateStr = d.format("YYYY-MM-DD");
    cells.push({
      date: dateStr,
      dayNumber: d.date(),
      dayOfWeek: d.day(),
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr),
    });
  }

  // 현재 달 날짜들
  for (let i = 1; i <= daysInCurMonth; i++) {
    const d = startOfMonth.date(i);
    const dateStr = d.format("YYYY-MM-DD");
    cells.push({
      date: dateStr,
      dayNumber: i,
      dayOfWeek: d.day(),
      isCurrentMonth: true,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr),
    });
  }

  // 다음 달 앞쪽 날짜 채우기 (7의 배수 맞추기)
  const remaining = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= remaining; i++) {
    const d = endOfMonth.add(i, "day");
    const dateStr = d.format("YYYY-MM-DD");
    cells.push({
      date: dateStr,
      dayNumber: d.date(),
      dayOfWeek: d.day(),
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr),
    });
  }

  return cells;
});

const prevMonth = () => {
  currentMonth.value = dayjs(currentMonth.value)
    .subtract(1, "month")
    .format("YYYY-MM");
};

const nextMonth = () => {
  currentMonth.value = dayjs(currentMonth.value)
    .add(1, "month")
    .format("YYYY-MM");
};

const goCurrentMonth = () => {
  currentMonth.value = dayjs().format("YYYY-MM");
};

const openDay = (dateStr: string) => {
  setDate(dateStr);
  router.push(`/?date=${dateStr}`);
};
</script>

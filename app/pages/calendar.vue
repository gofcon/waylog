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
          :title="$t('calendar.header.prevMonth')"
          @click="prevMonth"
        />
        <UButton
          color="primary"
          variant="subtle"
          size="sm"
          @click="goCurrentMonth"
        >
          {{ $t('calendar.header.thisMonth') }}
        </UButton>
        <UButton
          icon="i-lucide-chevron-right"
          color="neutral"
          variant="subtle"
          size="sm"
          :title="$t('calendar.header.nextMonth')"
          @click="nextMonth"
        />
      </div>
    </div>

    <!-- 월간 캘린더 전체 보기 그리드 -->
    <div
      class="flex-1 min-h-0 flex flex-col bg-default border border-default rounded-2xl shadow-sm overflow-hidden"
    >
      <!-- 요일 헤더 (일 ~ 토) -->
      <div
        class="shrink-0 grid grid-cols-7 border-b border-default bg-muted/70 text-center py-1.5 lg:py-2 text-xs lg:text-sm font-semibold"
      >
        <span class="text-error-500">{{ $t('calendar.weekdays.sun') }}</span>
        <span class="text-toned">{{ $t('calendar.weekdays.mon') }}</span>
        <span class="text-toned">{{ $t('calendar.weekdays.tue') }}</span>
        <span class="text-toned">{{ $t('calendar.weekdays.wed') }}</span>
        <span class="text-toned">{{ $t('calendar.weekdays.thu') }}</span>
        <span class="text-toned">{{ $t('calendar.weekdays.fri') }}</span>
        <span class="text-error-500">{{ $t('calendar.weekdays.sat') }}</span>
      </div>

      <!-- 날짜 셀 그리드 (7x5 또는 7x6) -->
      <div
        class="flex-1 min-h-0 auto-rows-fr grid grid-cols-7 divide-x divide-y divide-muted"
      >
        <div
          v-for="cell in calendarGrid"
          :key="cell.date"
          :class="[
            'min-w-0 min-h-0 overflow-hidden p-1 lg:p-2.5 flex flex-col justify-between transition-all cursor-pointer group',
            cell.isCurrentMonth
              ? 'bg-default hover:bg-muted/90'
              : 'bg-muted/40 text-dimmed opacity-60 hover:opacity-100',
            cell.isToday
              ? 'ring-2 ring-inset ring-primary-500 bg-primary-50/20 dark:bg-primary-950/20'
              : ''
          ]"
          @click="openDay(cell.date, Boolean(cell.summary?.has_content))"
        >
          <!-- 날짜 숫자 및 오늘 표시 -->
          <div class="flex items-center justify-center lg:justify-between">
            <span
              :class="[
                'text-xs font-bold rounded-md px-1.5 py-0.5 inline-block leading-none',
                cell.isToday
                  ? 'bg-primary-500 text-white'
                  : cell.dayOfWeek === 0 || cell.dayOfWeek === 6
                    ? 'text-error-500'
                    : 'text-default'
              ]"
            >
              {{ cell.dayNumber }}
            </span>
          </div>

          <!-- 활동 요약 배지 (모바일: 아이콘 중심 / 데스크톱: 텍스트 포함, IconText label-class 반응형 통합) -->
          <div
            class="flex flex-1 flex-col items-center lg:items-stretch justify-center gap-0.5 lg:gap-1 pt-0.5 lg:my-1.5"
          >
            <template v-if="cell.summary">
              <!-- 1. 일기 작성 상태 -->
              <GIconText
                v-if="cell.summary.has_content"
                icon="i-lucide-book-check"
                label-class="sr-only lg:not-sr-only"
                :label="cell.summary.title || $t('calendar.cell.journalWritten')"
                :title="cell.summary.title || $t('calendar.cell.journalWritten')"
                class="flex justify-center lg:justify-start gap-1 h-4 lg:h-auto px-1.5 lg:py-0.5 rounded text-[11px] font-medium bg-primary-100 lg:bg-primary-50 dark:bg-primary-950/80 lg:dark:bg-primary-950/60 text-primary-700 dark:text-primary-400 lg:border lg:border-primary-200/80 lg:dark:border-primary-800"
              />

              <!-- 2. 결제 금액 합계 -->
              <GIconText
                v-if="cell.summary.total_expense > 0"
                icon="i-lucide-credit-card"
                label-class="sr-only lg:not-sr-only"
                :label="$t('calendar.cell.amountUnit', { amount: f.number(cell.summary.total_expense) })"
                :title="$t('calendar.cell.amountUnit', { amount: f.number(cell.summary.total_expense) })"
                class="flex justify-center lg:justify-start gap-1 h-4 lg:h-auto px-1.5 lg:py-0.5 rounded text-[11px] font-bold bg-warning-100 lg:bg-warning-50 dark:bg-warning-950/80 lg:dark:bg-warning-950/60 text-warning-700 dark:text-warning-300 lg:border lg:border-warning-200/80 lg:dark:border-warning-800"
              />

              <!-- 3. 타임라인 이벤트 건수 -->
              <GIconText
                v-if="cell.summary.event_count > 0"
                icon="i-lucide-clock"
                :title="$t('calendar.cell.eventCount', { count: cell.summary.event_count })"
                class="flex justify-center lg:justify-start gap-0.5 lg:gap-1 h-4 lg:h-auto px-1.5 lg:py-0.5 rounded text-[9px] lg:text-[11px] font-bold lg:font-medium leading-none lg:leading-normal tabular-nums bg-gof-100 lg:bg-gof-50 dark:bg-gof-900/80 lg:dark:bg-gof-900/60 text-gof-700 dark:text-gof-200 lg:dark:text-gof-300 lg:border lg:border-gof-200/80 lg:dark:border-gof-700"
              >
                <span class="sr-only lg:not-sr-only">{{ $t('calendar.cell.eventCount', { count: cell.summary.event_count }) }}</span>
                <span aria-hidden="true" class="lg:hidden">{{ cell.summary.event_count }}</span>
              </GIconText>
            </template>
          </div>

          <!-- 호버 시 안내 힌트 (데스크톱 전용) -->
          <div
            class="hidden lg:block text-[9px] text-muted opacity-0 group-hover:opacity-100 transition-opacity text-right"
          >
            {{ cell.summary?.has_content ? $t('calendar.cell.viewJournal') : $t('calendar.cell.viewActivity') }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import 'dayjs/locale/ko'
import 'dayjs/locale/en'

definePageMeta({
  auth: true,
  panels: {
    // left: { open: true },
    left: false,
    right: false
  }
})

const { t, locale } = useI18n()
const f = useFormat()
const router = useRouter()
const { selectedDate, setDate } = useSelectedDate()

// 기준 월 상태: 공통 선택 날짜의 연/월과 자동 동기화
const currentMonth = ref(dayjs(selectedDate.value).format('YYYY-MM'))

watch(selectedDate, (newDate) => {
  const month = dayjs(newDate).format('YYYY-MM')
  if (month !== currentMonth.value) {
    currentMonth.value = month
  }
})

interface CalendarSummaryItem {
  date: string
  title: string
  mood: string
  weather: string
  has_content: boolean
  event_count: number
  total_expense: number
}

// 요약 데이터 조회 (비차단)
const { syncVersion } = useActivitySync()
const { data: summaryData, refresh } = useLazyFetch<{ summary: CalendarSummaryItem[] }>(
  '/api/calendar/summary'
)

watch(syncVersion, () => {
  refresh()
})

const summaryMap = computed(() => {
  const map = new Map<string, CalendarSummaryItem>()
  if (summaryData.value?.summary) {
    for (const item of summaryData.value.summary) {
      map.set(item.date, item)
    }
  }
  return map
})

const monthTitle = computed(() => {
  return dayjs(currentMonth.value).locale(locale.value).format(t('calendar.header.monthFormat'))
})

// 캘린더 그리드 셀 생성 (패딩 포함 7x5 또는 7x6)
const calendarGrid = computed(() => {
  const startOfMonth = dayjs(currentMonth.value).startOf('month')
  const endOfMonth = dayjs(currentMonth.value).endOf('month')

  const startDayOfWeek = startOfMonth.day() // 0(일) ~ 6(토)
  const daysInCurMonth = startOfMonth.daysInMonth()

  const cells = []
  const todayStr = dayjs().format('YYYY-MM-DD')

  // 이전 달 남은 날짜 채우기
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const d = startOfMonth.subtract(i + 1, 'day')
    const dateStr = d.format('YYYY-MM-DD')
    cells.push({
      date: dateStr,
      dayNumber: d.date(),
      dayOfWeek: d.day(),
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr)
    })
  }

  // 현재 달 날짜들
  for (let i = 1; i <= daysInCurMonth; i++) {
    const d = startOfMonth.date(i)
    const dateStr = d.format('YYYY-MM-DD')
    cells.push({
      date: dateStr,
      dayNumber: i,
      dayOfWeek: d.day(),
      isCurrentMonth: true,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr)
    })
  }

  // 다음 달 앞쪽 날짜 채우기 (7의 배수 맞추기)
  const remaining = (7 - (cells.length % 7)) % 7
  for (let i = 1; i <= remaining; i++) {
    const d = endOfMonth.add(i, 'day')
    const dateStr = d.format('YYYY-MM-DD')
    cells.push({
      date: dateStr,
      dayNumber: d.date(),
      dayOfWeek: d.day(),
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      summary: summaryMap.value.get(dateStr)
    })
  }

  return cells
})

const prevMonth = () => {
  currentMonth.value = dayjs(currentMonth.value)
    .subtract(1, 'month')
    .format('YYYY-MM')
}

const nextMonth = () => {
  currentMonth.value = dayjs(currentMonth.value)
    .add(1, 'month')
    .format('YYYY-MM')
}

const goCurrentMonth = () => {
  currentMonth.value = dayjs().format('YYYY-MM')
}

const openDay = (dateStr: string, hasJournal: boolean) => {
  setDate(dateStr)
  router.push(hasJournal ? `/?date=${dateStr}` : `/activity/location?date=${dateStr}`)
}
</script>

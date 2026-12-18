import dayjs from 'dayjs'
import 'dayjs/locale/ko'

dayjs.locale('ko')

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

export function isValidDateKey(value: unknown): value is string {
  return typeof value === 'string' && DATE_KEY_RE.test(value) && dayjs(value).isValid()
}

/** 조회 구간 최대 길이 (일) — 응답 크기·서버리스 시간 제한 고려 */
export const MAX_RANGE_DAYS = 31

/**
 * 앱 전역 공통 선택 날짜 (YYYY-MM-DD)
 * - 헤더 날짜 컨트롤, 일기 홈(/), 활동 내역(/activity), 캘린더(/calendar), 날짜별 GPS 동기화에서 공유
 * - 구간 선택 시 selectedDate 는 구간의 마지막 날 → 단일 날짜가 필요한 화면(일기·동기화·수정)은 그대로 사용
 * - rangeFrom ~ selectedDate 구간은 목록 조회(활동·사진)에만 사용
 */
export function useSelectedDate() {
  const selectedDate = useState<string>('waylog:selected-date', () => dayjs().format('YYYY-MM-DD'))
  // 구간 시작일 (null = 단일 날짜)
  const rangeStart = useState<string | null>('waylog:range-start', () => null)

  const isRange = computed(() => Boolean(rangeStart.value && rangeStart.value < selectedDate.value))
  const rangeFrom = computed(() => (isRange.value ? rangeStart.value! : selectedDate.value))
  const rangeDays = computed(() => dayjs(selectedDate.value).diff(dayjs(rangeFrom.value), 'day') + 1)

  /** 단일 날짜 선택 (구간 해제) */
  const setDate = (value: string) => {
    if (isValidDateKey(value)) {
      selectedDate.value = value
      rangeStart.value = null
    }
  }

  /** 구간 선택: 순서는 자동 정렬, 최대 MAX_RANGE_DAYS 일 (넘으면 마지막 날 기준으로 자름) */
  const setRange = (start: string, end: string) => {
    if (!isValidDateKey(start) || !isValidDateKey(end)) return
    const to = start <= end ? end : start
    const earliest = dayjs(to).subtract(MAX_RANGE_DAYS - 1, 'day').format('YYYY-MM-DD')
    const picked = start <= end ? start : end
    const from = picked < earliest ? earliest : picked
    selectedDate.value = to
    rangeStart.value = from < to ? from : null
  }

  /** 이전/다음: 구간이면 구간 길이만큼 이동, 아니면 하루 */
  const shift = (direction: 1 | -1) => {
    const days = isRange.value ? rangeDays.value : 1
    const move = (d: string) => dayjs(d).add(direction * days, 'day').format('YYYY-MM-DD')
    if (isRange.value) rangeStart.value = move(rangeStart.value!)
    selectedDate.value = move(selectedDate.value)
  }
  const prevDay = () => shift(-1)
  const nextDay = () => shift(1)

  const goToday = () => {
    setDate(dayjs().format('YYYY-MM-DD'))
  }

  const isToday = computed(() => selectedDate.value === dayjs().format('YYYY-MM-DD'))

  const dayOfWeek = computed(() => dayjs(selectedDate.value).format('ddd'))

  return {
    selectedDate,
    rangeFrom,
    isRange,
    rangeDays,
    setDate,
    setRange,
    prevDay,
    nextDay,
    goToday,
    isToday,
    dayOfWeek
  }
}

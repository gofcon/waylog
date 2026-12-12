import dayjs from 'dayjs';
import 'dayjs/locale/ko';

dayjs.locale('ko');

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateKey(value: unknown): value is string {
  return typeof value === 'string' && DATE_KEY_RE.test(value) && dayjs(value).isValid();
}

/**
 * 앱 전역 공통 선택 날짜 (YYYY-MM-DD)
 * - 헤더 날짜 컨트롤, 일기 홈(/), 활동 내역(/activity), 캘린더(/calendar), 날짜별 GPS 동기화에서 공유
 */
export function useSelectedDate() {
  const selectedDate = useState<string>('waylog:selected-date', () => dayjs().format('YYYY-MM-DD'));

  const setDate = (value: string) => {
    if (isValidDateKey(value)) {
      selectedDate.value = value;
    }
  };

  const prevDay = () => {
    selectedDate.value = dayjs(selectedDate.value).subtract(1, 'day').format('YYYY-MM-DD');
  };

  const nextDay = () => {
    selectedDate.value = dayjs(selectedDate.value).add(1, 'day').format('YYYY-MM-DD');
  };

  const goToday = () => {
    selectedDate.value = dayjs().format('YYYY-MM-DD');
  };

  const isToday = computed(() => selectedDate.value === dayjs().format('YYYY-MM-DD'));

  const dayOfWeek = computed(() => dayjs(selectedDate.value).format('ddd'));

  const formattedKorean = computed(() => dayjs(selectedDate.value).format('YYYY년 M월 D일 (ddd)'));

  return {
    selectedDate,
    setDate,
    prevDay,
    nextDay,
    goToday,
    isToday,
    dayOfWeek,
    formattedKorean
  };
}

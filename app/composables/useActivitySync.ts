import dayjs from 'dayjs';
import type { DropdownMenuItem } from '@nuxt/ui';
import type {
  ActivitiesApiResponse,
  RefinedTimelineEvent,
  RelaySyncResponse
} from '#shared/types/domain';

const getErrorMessage = (err: unknown, fallback = '알 수 없는 오류'): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || fallback;
};

/**
 * 앱 전역 활동 데이터 동기화 Composable
 * - 데스크톱 헤더(#header-actions) 및 모바일 푸터(#footer-actions)의 <GlobalSyncMenu />에서 공통 사용
 * - 동기화 완료 시 syncVersion을 증가시켜 현재 열려 있는 페이지(일기 홈·캘린더·활동 내역)가 즉시 새로고침되도록 연동
 */
export const useActivitySync = () => {
  const { selectedDate, setDate } = useSelectedDate();
  const { notifySuccess, notifyError, confirmAction } = useAppFeedback();

  const isSyncingRelay = useState<boolean>('activity-sync-relay', () => false);
  const isSyncingExpenseRelay = useState<boolean>('activity-sync-expense-relay', () => false);
  const isSyncingChrome = useState<boolean>('activity-sync-chrome', () => false);
  const isPhotoUploadModalOpen = useState<boolean>('activity-sync-photo-modal', () => false);
  const photoModalEvents = useState<RefinedTimelineEvent[]>('activity-sync-photo-events', () => []);
  const syncVersion = useState<number>('activity-sync-version', () => 0);

  const isAnySyncing = computed(() =>
    isSyncingRelay.value || isSyncingExpenseRelay.value || isSyncingChrome.value
  );

  const notifySyncCompleted = () => {
    syncVersion.value += 1;
  };

  const triggerRelaySync = async (options?: { fullSync?: boolean; date?: string }) => {
    if (options?.fullSync) {
      const confirmed = await confirmAction({
        title: '전체 GPS 재동기화',
        message: '수집된 전체 위치 데이터를 처음부터 분할 재동기화할까요?\n이미 등록된 항목은 중복 저장되지 않고 건너뜁니다.',
        confirmLabel: '전체 재동기화'
      });
      if (!confirmed) return;
    }

    isSyncingRelay.value = true;
    try {
      const res = await $fetch<RelaySyncResponse>('/api/sync/relay', {
        method: 'POST',
        body: {
          fullSync: Boolean(options?.fullSync),
          date: options?.date || undefined
        }
      });
      notifySuccess('GPS 동기화 완료', res.message);
      if (options?.date) {
        setDate(options.date);
      } else if (res.totalPoints > 0 && !options?.fullSync) {
        setDate(dayjs().format('YYYY-MM-DD'));
      }
      notifySyncCompleted();
    } catch (err) {
      notifyError('GPS 동기화 실패', getErrorMessage(err, '서버 연결 오류'));
    } finally {
      isSyncingRelay.value = false;
    }
  };

  const triggerTimelineStorageSync = async (options?: { date?: string; days?: number }) => {
    isSyncingRelay.value = true;
    try {
      const res = await $fetch<{
        success: boolean;
        importedCount: number;
        skippedCount: number;
        message: string;
      }>('/api/sync/timeline-storage', {
        method: 'POST',
        body: {
          date: options?.date || undefined,
          days: options?.days || undefined,
          limit: 150
        }
      });
      notifySuccess('타임라인 저장소 동기화 완료', res.message);
      notifySyncCompleted();
    } catch (err) {
      notifyError('타임라인 저장소 동기화 실패', getErrorMessage(err, '저장소 연결 오류'));
    } finally {
      isSyncingRelay.value = false;
    }
  };

  const triggerExpenseRelaySync = async () => {
    isSyncingExpenseRelay.value = true;
    try {
      const res = await $fetch<{ success: boolean; message: string }>('/api/sync/expense-relay', {
        method: 'POST'
      });
      notifySuccess('결제 푸시 동기화 완료', res.message);
      notifySyncCompleted();
    } catch (err) {
      notifyError('결제 푸시 동기화 실패', getErrorMessage(err, 'OCI 결제 중계기 연결 오류'));
    } finally {
      isSyncingExpenseRelay.value = false;
    }
  };

  const triggerChromeSync = async () => {
    isSyncingChrome.value = true;
    try {
      const targetDate = selectedDate.value || dayjs().format('YYYY-MM-DD');
      const res = await $fetch<{ success: boolean; message: string; importedCount?: number }>('/api/sync/chrome', {
        method: 'POST',
        body: { date: targetDate }
      });
      if (res.success) {
        notifySuccess('웹 기록 동기화 완료', res.message);
        notifySyncCompleted();
      } else {
        notifyError('웹 기록 동기화 실패', res.message);
      }
    } catch (err) {
      notifyError('웹 기록 동기화 실패', getErrorMessage(err, 'Chrome 동기화 오류'));
    } finally {
      isSyncingChrome.value = false;
    }
  };

  const openPhotoUploadModal = async () => {
    isPhotoUploadModalOpen.value = true;
    try {
      const res = await $fetch<ActivitiesApiResponse>('/api/activities', {
        query: {
          type: 'timeline',
          date: selectedDate.value,
          today: dayjs().format('YYYY-MM-DD')
        }
      });
      photoModalEvents.value = res.activities || [];
    } catch {
      photoModalEvents.value = [];
    }
  };

  const allSyncMenuItems = computed<DropdownMenuItem[][]>(() => [
    [
      { label: '장소 (GPS · 타임라인)', type: 'label' },
      {
        label: 'GPS 동기화 (최신)',
        icon: 'i-lucide-satellite',
        onSelect: () => triggerRelaySync()
      },
      {
        label: `선택 날짜(${selectedDate.value}) GPS 동기화`,
        icon: 'i-lucide-calendar-search',
        onSelect: () => triggerRelaySync({ date: selectedDate.value })
      },
      {
        label: '전체 GPS 재동기화',
        icon: 'i-lucide-history',
        onSelect: () => triggerRelaySync({ fullSync: true })
      },
      {
        label: `저장소 타임라인 (${selectedDate.value})`,
        icon: 'i-lucide-hard-drive-download',
        onSelect: () => triggerTimelineStorageSync({ date: selectedDate.value })
      },
      {
        label: '저장소 타임라인 최근 7일',
        icon: 'i-lucide-cloud-download',
        onSelect: () => triggerTimelineStorageSync({ days: 7 })
      },
      {
        label: '사진 자동 첨부 (EXIF · 폴더)',
        icon: 'i-lucide-images',
        onSelect: () => openPhotoUploadModal()
      }
    ],
    [
      { label: '메시지 · 지출', type: 'label' },
      {
        label: '결제 푸시 동기화',
        icon: 'i-lucide-credit-card',
        onSelect: () => triggerExpenseRelaySync()
      }
    ],
    [
      { label: '웹 브라우징', type: 'label' },
      {
        label: `Chrome 웹 기록 동기화 (${selectedDate.value})`,
        icon: 'i-lucide-globe',
        onSelect: () => triggerChromeSync()
      }
    ]
  ]);

  return {
    isSyncingRelay,
    isSyncingExpenseRelay,
    isSyncingChrome,
    isAnySyncing,
    isPhotoUploadModalOpen,
    photoModalEvents,
    syncVersion,
    allSyncMenuItems,
    notifySyncCompleted,
    triggerRelaySync,
    triggerTimelineStorageSync,
    triggerExpenseRelaySync,
    triggerChromeSync,
    openPhotoUploadModal
  };
};

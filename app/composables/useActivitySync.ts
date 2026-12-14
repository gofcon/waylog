import dayjs from 'dayjs'
import type { DropdownMenuItem } from '@nuxt/ui'
import type {
  ActivitiesApiResponse,
  RefinedTimelineEvent,
  RelaySyncResponse
} from '#shared/types/domain'

/**
 * 앱 전역 활동 데이터 동기화 Composable
 * - 데스크톱 헤더(#header-actions) 및 모바일 푸터(#footer-actions)의 <GlobalSyncMenu />에서 공통 사용
 * - 동기화 완료 시 syncVersion을 증가시켜 현재 열려 있는 페이지(일기 홈·캘린더·활동 내역)가 즉시 새로고침되도록 연동
 */
export const useActivitySync = () => {
  const { t } = useI18n()
  const { selectedDate, setDate } = useSelectedDate()
  const { notifySuccess, notifyError, confirmAction } = useAppFeedback()

  const isSyncingRelay = useState<boolean>('activity-sync-relay', () => false)
  const isSyncingExpenseRelay = useState<boolean>('activity-sync-expense-relay', () => false)
  const isSyncingChrome = useState<boolean>('activity-sync-chrome', () => false)
  const isPhotoUploadModalOpen = useState<boolean>('activity-sync-photo-modal', () => false)
  const photoModalEvents = useState<RefinedTimelineEvent[]>('activity-sync-photo-events', () => [])
  const syncVersion = useState<number>('activity-sync-version', () => 0)

  const isAnySyncing = computed(() =>
    isSyncingRelay.value || isSyncingExpenseRelay.value || isSyncingChrome.value
  )

  const notifySyncCompleted = () => {
    syncVersion.value += 1
  }

  const triggerRelaySync = async (options?: { fullSync?: boolean, date?: string }) => {
    if (options?.fullSync) {
      const confirmed = await confirmAction({
        title: t('sync.gpsFullConfirmTitle'),
        message: t('sync.gpsFullConfirmMessage'),
        confirmLabel: t('sync.gpsFullConfirmLabel')
      })
      if (!confirmed) return
    }

    isSyncingRelay.value = true
    try {
      const res = await $fetch<RelaySyncResponse>('/api/sync/relay', {
        method: 'POST',
        body: {
          fullSync: Boolean(options?.fullSync),
          date: options?.date || undefined
        }
      })
      notifySuccess(t('sync.gpsSuccess'), res.message)
      if (options?.date) {
        setDate(options.date)
      } else if (res.totalPoints > 0 && !options?.fullSync) {
        setDate(dayjs().format('YYYY-MM-DD'))
      }
      notifySyncCompleted()
    } catch (err) {
      notifyError(t('sync.gpsFailed'), getErrorMessage(err, '서버 연결 오류'))
    } finally {
      isSyncingRelay.value = false
    }
  }

  const triggerTimelineStorageSync = async (options?: { date?: string, days?: number }) => {
    isSyncingRelay.value = true
    try {
      const res = await $fetch<{
        success: boolean
        importedCount: number
        skippedCount: number
        message: string
      }>('/api/sync/timeline-storage', {
        method: 'POST',
        body: {
          date: options?.date || undefined,
          days: options?.days || undefined,
          limit: 150
        }
      })
      notifySuccess(t('sync.storageSuccess'), res.message)
      notifySyncCompleted()
    } catch (err) {
      notifyError(t('sync.storageFailed'), getErrorMessage(err, '저장소 연결 오류'))
    } finally {
      isSyncingRelay.value = false
    }
  }

  const triggerExpenseRelaySync = async () => {
    isSyncingExpenseRelay.value = true
    try {
      const res = await $fetch<{ success: boolean, message: string }>('/api/sync/expense-relay', {
        method: 'POST'
      })
      notifySuccess(t('sync.expenseSuccess'), res.message)
      notifySyncCompleted()
    } catch (err) {
      notifyError(t('sync.expenseFailed'), getErrorMessage(err, 'OCI 결제 중계기 연결 오류'))
    } finally {
      isSyncingExpenseRelay.value = false
    }
  }

  const triggerChromeSync = async () => {
    isSyncingChrome.value = true
    try {
      const targetDate = selectedDate.value || dayjs().format('YYYY-MM-DD')
      const res = await $fetch<{ success: boolean, message: string, importedCount?: number }>('/api/sync/chrome', {
        method: 'POST',
        body: { date: targetDate }
      })
      if (res.success) {
        notifySuccess(t('sync.chromeSuccess'), res.message)
        notifySyncCompleted()
      } else {
        notifyError(t('sync.chromeFailed'), res.message)
      }
    } catch (err) {
      notifyError(t('sync.chromeFailed'), getErrorMessage(err, 'Chrome 동기화 오류'))
    } finally {
      isSyncingChrome.value = false
    }
  }

  const openPhotoUploadModal = async () => {
    isPhotoUploadModalOpen.value = true
    try {
      const res = await $fetch<ActivitiesApiResponse>('/api/activities', {
        query: {
          type: 'timeline',
          date: selectedDate.value,
          today: dayjs().format('YYYY-MM-DD')
        }
      })
      photoModalEvents.value = res.activities || []
    } catch {
      photoModalEvents.value = []
    }
  }

  const allSyncMenuItems = computed<DropdownMenuItem[][]>(() => [
    [
      { label: t('sync.sectionLocation'), type: 'label' },
      {
        label: t('sync.gpsLatest'),
        icon: 'i-lucide-satellite',
        onSelect: () => triggerRelaySync()
      },
      {
        label: t('sync.gpsByDate', { date: selectedDate.value }),
        icon: 'i-lucide-calendar-search',
        onSelect: () => triggerRelaySync({ date: selectedDate.value })
      },
      {
        label: t('sync.gpsFull'),
        icon: 'i-lucide-history',
        onSelect: () => triggerRelaySync({ fullSync: true })
      },
      {
        label: t('sync.storageByDate', { date: selectedDate.value }),
        icon: 'i-lucide-hard-drive-download',
        onSelect: () => triggerTimelineStorageSync({ date: selectedDate.value })
      },
      {
        label: t('sync.storageRecent7d'),
        icon: 'i-lucide-cloud-download',
        onSelect: () => triggerTimelineStorageSync({ days: 7 })
      },
      {
        label: t('sync.photoAutoAttach'),
        icon: 'i-lucide-images',
        onSelect: () => openPhotoUploadModal()
      }
    ],
    [
      { label: t('sync.sectionMessages'), type: 'label' },
      {
        label: t('sync.expenseRelay'),
        icon: 'i-lucide-credit-card',
        onSelect: () => triggerExpenseRelaySync()
      }
    ],
    [
      { label: t('sync.sectionBrowse'), type: 'label' },
      {
        label: t('sync.chromeByDate', { date: selectedDate.value }),
        icon: 'i-lucide-globe',
        onSelect: () => triggerChromeSync()
      }
    ]
  ])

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
  }
}

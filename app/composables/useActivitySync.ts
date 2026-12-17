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
  const notify = useNotify()
  const confirm = useConfirm()

  const isSyncingRelay = useState<boolean>('activity-sync-relay', () => false)
  const isSyncingExpenseRelay = useState<boolean>('activity-sync-expense-relay', () => false)
  const isSyncingChrome = useState<boolean>('activity-sync-chrome', () => false)
  const isSyncingPhotos = useState<boolean>('activity-sync-photos', () => false)
  const isPhotoUploadModalOpen = useState<boolean>('activity-sync-photo-modal', () => false)
  const photoModalEvents = useState<RefinedTimelineEvent[]>('activity-sync-photo-events', () => [])
  const syncVersion = useState<number>('activity-sync-version', () => 0)

  const isAnySyncing = computed(() =>
    isSyncingRelay.value || isSyncingExpenseRelay.value || isSyncingChrome.value || isSyncingPhotos.value
  )

  const notifySyncCompleted = () => {
    syncVersion.value += 1
  }

  const triggerRelaySync = async (options?: { fullSync?: boolean, date?: string }) => {
    if (options?.fullSync) {
      const confirmed = await confirm({
        title: t('sync.gpsFullConfirmTitle'),
        description: t('sync.gpsFullConfirmMessage'),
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
      notify.success(t('sync.gpsSuccess'), res.message)
      if (options?.date) {
        setDate(options.date)
      } else if (res.totalPoints > 0 && !options?.fullSync) {
        setDate(dayjs().format('YYYY-MM-DD'))
      }
      notifySyncCompleted()
    } catch (err) {
      notify.error(t('sync.gpsFailed'), toErrorMessage(err, t('sync.errors.serverConnection')))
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
      notify.success(t('sync.storageSuccess'), res.message)
      notifySyncCompleted()
    } catch (err) {
      notify.error(t('sync.storageFailed'), toErrorMessage(err, t('sync.errors.storageConnection')))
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
      notify.success(t('sync.expenseSuccess'), res.message)
      notifySyncCompleted()
    } catch (err) {
      notify.error(t('sync.expenseFailed'), toErrorMessage(err, t('sync.errors.expenseRelayConnection')))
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
        notify.success(t('sync.chromeSuccess'), res.message)
        notifySyncCompleted()
      } else {
        notify.error(t('sync.chromeFailed'), res.message)
      }
    } catch (err) {
      notify.error(t('sync.chromeFailed'), toErrorMessage(err, t('sync.errors.chromeSync')))
    } finally {
      isSyncingChrome.value = false
    }
  }

  const triggerS3PhotoScan = async (options?: { date?: string }) => {
    isSyncingPhotos.value = true
    try {
      const res = await $fetch<{
        success: boolean
        newlyLinkedCount: number
        message: string
      }>('/api/photos/scan-s3', {
        method: 'POST',
        body: options?.date ? { date: options.date } : {}
      })
      if (res.newlyLinkedCount > 0) {
        notify.success(t('sync.photoScanSuccess'), res.message)
        notifySyncCompleted()
      } else {
        notify.warning(t('sync.photoScanSuccess'), res.message)
      }
    } catch (err) {
      notify.fromError(err, t('sync.photoScanFailed'))
    } finally {
      isSyncingPhotos.value = false
    }
  }

  const triggerLocalPhotoFolderScan = async (options?: { date?: string, paths?: string }) => {
    isSyncingPhotos.value = true
    try {
      const res = await $fetch<{
        success: boolean
        newlyLinkedCount?: number
        message: string
      }>('/api/photos/scan-folder', {
        method: 'POST',
        body: {
          date: options?.date || undefined,
          paths: options?.paths !== undefined ? options.paths : undefined,
          savePaths: options?.paths !== undefined
        }
      })
      if ((res.newlyLinkedCount ?? 1) > 0) {
        notify.success(t('sync.photoLocalFolderSuccess'), res.message)
        notifySyncCompleted()
      } else {
        notify.warning(t('sync.photoLocalFolderSuccess'), res.message)
      }
    } catch (err) {
      notify.fromError(err, t('sync.photoLocalFolderFailed'))
    } finally {
      isSyncingPhotos.value = false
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
      }
    ],
    [
      { label: t('sync.sectionPhotos'), type: 'label' },
      {
        label: t('sync.photoR2ScanByDate', { date: selectedDate.value }),
        icon: 'i-lucide-calendar-search',
        onSelect: () => triggerS3PhotoScan({ date: selectedDate.value })
      },
      {
        label: t('sync.photoR2ScanAll'),
        icon: 'i-lucide-scan-search',
        onSelect: () => triggerS3PhotoScan()
      },
      {
        label: t('sync.photoLocalFolderScanByDate', { date: selectedDate.value }),
        icon: 'i-lucide-folder-search',
        onSelect: () => triggerLocalPhotoFolderScan({ date: selectedDate.value })
      },
      {
        label: t('sync.photoLocalFolderScanAll'),
        icon: 'i-lucide-folder-sync',
        onSelect: () => triggerLocalPhotoFolderScan()
      },
      {
        label: t('sync.photoAutoAttach'),
        icon: 'i-lucide-upload',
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
    isSyncingPhotos,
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
    triggerS3PhotoScan,
    triggerLocalPhotoFolderScan,
    openPhotoUploadModal
  }
}

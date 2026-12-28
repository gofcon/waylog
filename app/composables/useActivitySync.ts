import dayjs from 'dayjs'
import type { DropdownMenuItem } from '@nuxt/ui'
import type {
  ActivitiesApiResponse,
  RefinedTimelineEvent,
  RelaySyncResponse,
  UserStorageState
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
  const isSyncingMemos = useState<boolean>('activity-sync-memos', () => false)
  const isSyncingChrome = useState<boolean>('activity-sync-chrome', () => false)
  const isSyncingPhotos = useState<boolean>('activity-sync-photos', () => false)
  const isPhotoUploadModalOpen = useState<boolean>('activity-sync-photo-modal', () => false)
  const photoModalEvents = useState<RefinedTimelineEvent[]>('activity-sync-photo-events', () => [])
  const syncVersion = useState<number>('activity-sync-version', () => 0)
  // 개인 저장소 상태 (읽기만. 불러오기는 useUserStorage 가 함). 읽기 전용 키면 앱에서 사진을 올리지 않음
  const { data: storage } = useNuxtData<UserStorageState>('waylog-user-storage')
  const canUploadPhotos = computed(() => Boolean(storage.value?.configured && !storage.value.readOnly && storage.value.hasSecret))
  const storageProvider = computed(() => storage.value?.provider || 'gsync')
  const isGsyncLinked = computed(() => Boolean(storage.value?.gsync || storage.value?.provider === 'gtrace'))
  const isAndroidDevice = computed(() => import.meta.client && /android/i.test(navigator.userAgent))

  const triggerGsyncAppSync = (folderId?: string) => {
    if (!import.meta.client || !isAndroidDevice.value) return
    const scheme = storageProvider.value === 'gtrace' ? 'gtrace' : 'gsync'
    const url = folderId ? `${scheme}://sync?folder=${encodeURIComponent(folderId)}` : `${scheme}://sync`
    window.location.href = url
    notify.info(
      storageProvider.value === 'gtrace' ? t('sync.gtraceAppTriggered') : t('sync.gsyncAppTriggered'),
      storageProvider.value === 'gtrace' ? t('sync.gtraceAppTriggeredDesc') : t('sync.gsyncAppTriggeredDesc')
    )
  }

  const isAnySyncing = computed(() =>
    isSyncingRelay.value || isSyncingMemos.value || isSyncingChrome.value || isSyncingPhotos.value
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

  const triggerTrackStorageSync = async (options?: { date?: string, all?: boolean }) => {
    if (options?.all) {
      const confirmed = await confirm({
        title: t('sync.trackStorageFullConfirmTitle'),
        description: t('sync.trackStorageFullConfirmMessage'),
        confirmLabel: t('sync.trackStorageFullConfirmLabel')
      })
      if (!confirmed) return
    }

    isSyncingRelay.value = true
    try {
      const res = await $fetch<{
        success: boolean
        insertedPoints: number
        message: string
      }>('/api/sync/track-storage', {
        method: 'POST',
        body: {
          date: options?.date || undefined,
          all: Boolean(options?.all)
        }
      })
      if (res.insertedPoints > 0) {
        notify.success(t('sync.trackStorageSuccess'), res.message)
        notifySyncCompleted()
      } else {
        notify.info(t('sync.trackStorageSuccess'), res.message)
      }
    } catch (err) {
      notify.error(t('sync.trackStorageFailed'), toErrorMessage(err, t('sync.errors.storageConnection')))
    } finally {
      isSyncingRelay.value = false
    }
  }

  const triggerTimelineStorageSync = async (options?: { date?: string, days?: number }) => {
    isSyncingRelay.value = true
    try {
      let offset = 0
      let totalImported = 0
      let totalSkipped = 0
      let lastMessage = ''
      for (let round = 0; round < 30; round++) {
        const res = await $fetch<{
          success: boolean
          importedCount: number
          skippedCount: number
          nextOffset?: number
          hasMore?: boolean
          message: string
        }>('/api/sync/timeline-storage', {
          method: 'POST',
          body: {
            // 직접 고른 날짜 · 기간은 이미 읽은 파일도 다시 읽음
            all: true,
            date: options?.date || undefined,
            days: options?.days || undefined,
            offset,
            limit: 150
          }
        })
        totalImported += res.importedCount || 0
        totalSkipped += res.skippedCount || 0
        lastMessage = res.message
        if (!res.hasMore || !res.nextOffset || res.nextOffset <= offset) break
        offset = res.nextOffset
      }
      const summary = offset > 0
        ? `${lastMessage} (누적 신규 ${totalImported}건 · 중복 ${totalSkipped}건)`
        : lastMessage
      notify.success(t('sync.storageSuccess'), summary)
      notifySyncCompleted()
    } catch (err) {
      notify.error(t('sync.storageFailed'), toErrorMessage(err, t('sync.errors.storageConnection')))
    } finally {
      isSyncingRelay.value = false
    }
  }

  const triggerMemoStorageSync = async () => {
    isSyncingMemos.value = true
    try {
      const res = await $fetch<{ success: boolean, importedCount: number, message: string }>('/api/sync/memo-storage', {
        method: 'POST'
      })
      if (res.importedCount > 0) {
        notify.success(t('sync.memoStorageSuccess'), res.message)
        notifySyncCompleted()
      } else {
        notify.info(t('sync.memoStorageSuccess'), res.message)
      }
    } catch (err) {
      notify.fromError(err, t('sync.memoStorageFailed'))
    } finally {
      isSyncingMemos.value = false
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
        label: t('sync.trackStorageLatest'),
        icon: 'i-lucide-navigation',
        onSelect: () => triggerTrackStorageSync()
      },
      {
        label: t('sync.trackStorageByDate', { date: selectedDate.value }),
        icon: 'i-lucide-calendar-search',
        onSelect: () => triggerTrackStorageSync({ date: selectedDate.value })
      },
      {
        label: t('sync.trackStorageFull'),
        icon: 'i-lucide-history',
        onSelect: () => triggerTrackStorageSync({ all: true })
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
      ...(canUploadPhotos.value
        ? [{
            label: t('sync.photoAutoAttach'),
            icon: 'i-lucide-upload',
            onSelect: () => openPhotoUploadModal()
          }]
        : [])
    ],
    [
      { label: t('sync.sectionMessages'), type: 'label' },
      {
        label: t('sync.memoStorage'),
        icon: 'i-lucide-message-square-text',
        onSelect: () => triggerMemoStorageSync()
      }
    ],
    ...(isGsyncLinked.value || isAndroidDevice.value
      ? [[
          { label: storageProvider.value === 'gtrace' ? t('sync.sectionGtraceApp') : t('sync.sectionGsyncApp'), type: 'label' as const },
          {
            label: isAndroidDevice.value
              ? (storageProvider.value === 'gtrace' ? t('sync.gtraceAppSync') : t('sync.gsyncAppSync'))
              : `${storageProvider.value === 'gtrace' ? t('sync.gtraceAppSync') : t('sync.gsyncAppSync')} (${t('sync.gsyncAppAndroidOnly')})`,
            icon: 'i-lucide-folder-sync',
            disabled: !isAndroidDevice.value,
            onSelect: () => triggerGsyncAppSync()
          }
        ]]
      : [])
  ])

  return {
    isSyncingRelay,
    isSyncingMemos,
    isSyncingChrome,
    isSyncingPhotos,
    isAnySyncing,
    storageProvider,
    isGsyncLinked,
    isAndroidDevice,
    isPhotoUploadModalOpen,
    photoModalEvents,
    syncVersion,
    allSyncMenuItems,
    notifySyncCompleted,
    triggerGsyncAppSync,
    triggerRelaySync,
    triggerTrackStorageSync,
    triggerTimelineStorageSync,
    triggerMemoStorageSync,
    triggerChromeSync,
    triggerS3PhotoScan,
    openPhotoUploadModal
  }
}

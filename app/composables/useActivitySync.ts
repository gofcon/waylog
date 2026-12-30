import dayjs from 'dayjs'
import type { DropdownMenuItem } from '@nuxt/ui'
import type {
  ActivitiesApiResponse,
  PlaceSyncReport,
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
  const { invalidatePlaceGroups } = useMapBase()

  const isSyncingRelay = useState<boolean>('activity-sync-relay', () => false)
  const isSyncingMemos = useState<boolean>('activity-sync-memos', () => false)
  const isSyncingPlaces = useState<boolean>('activity-sync-places', () => false)
  const isSyncingChrome = useState<boolean>('activity-sync-chrome', () => false)
  const isSyncingPhotos = useState<boolean>('activity-sync-photos', () => false)
  const isPhotoUploadModalOpen = useState<boolean>('activity-sync-photo-modal', () => false)
  const photoModalEvents = useState<RefinedTimelineEvent[]>('activity-sync-photo-events', () => [])
  const syncVersion = useState<number>('activity-sync-version', () => 0)
  // 개인 저장소 상태 (읽기만. 불러오기는 useUserStorage 가 함). 읽기 전용 키면 앱에서 사진을 올리지 않음
  const { data: storage } = useNuxtData<UserStorageState>('waylog-user-storage')
  const canUploadPhotos = computed(() => Boolean(storage.value?.configured && !storage.value.readOnly && storage.value.hasSecret))
  const isStorageConfigured = computed(() => Boolean(storage.value?.configured))
  const isAndroidDevice = computed(() => import.meta.client && /android/i.test(navigator.userAgent))

  /** 이 폰의 GTrace 앱에 폴더 동기화를 요청 */
  const triggerGtraceAppSync = () => {
    if (!import.meta.client || !isAndroidDevice.value) return
    window.location.href = 'gtrace://sync'
    notify.info(t('sync.gtraceAppTriggered'), t('sync.gtraceAppTriggeredDesc'))
  }

  const isAnySyncing = computed(() =>
    isSyncingRelay.value || isSyncingMemos.value || isSyncingPlaces.value || isSyncingChrome.value || isSyncingPhotos.value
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

  /** 앱과 장소 이름·묶음을 서로 맞춤. 결과가 없으면 실패한 것 */
  const triggerPlaceSync = async (): Promise<PlaceSyncReport | undefined> => {
    isSyncingPlaces.value = true
    try {
      const report = await $fetch<PlaceSyncReport>('/api/sync/places', { method: 'POST' })
      const { added, updated, removed, merged, groups } = report
      const hasChanges = added + updated + removed + merged + groups > 0
      const summary = hasChanges ? t('sync.places.received', { added, updated, removed, merged, groups }) : t('sync.places.noChanges')
      if (report.status === 'noStorage' || report.status === 'admin' || report.status === 'readOnly') {
        notify.warning(t(`sync.places.${report.status}`), report.status === 'readOnly' ? summary : undefined)
      } else if (report.badFiles > 0) {
        notify.warning(t('sync.places.badFiles', { count: report.badFiles }), summary)
      } else {
        notify.success(t('sync.places.success'), summary)
      }
      if (hasChanges) {
        invalidatePlaceGroups()
        notifySyncCompleted()
      }
      return report
    } catch (err) {
      notify.error(t('sync.places.failed'), toErrorMessage(err, t('sync.errors.storageConnection')))
    } finally {
      isSyncingPlaces.value = false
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
      },
      {
        label: t('sync.places.menu'),
        icon: 'i-lucide-map-pinned',
        onSelect: () => {
          void triggerPlaceSync()
        }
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
    ...(isStorageConfigured.value || isAndroidDevice.value
      ? [[
          { label: t('sync.sectionGtraceApp'), type: 'label' as const },
          {
            label: isAndroidDevice.value
              ? t('sync.gtraceAppSync')
              : `${t('sync.gtraceAppSync')} (${t('sync.gtraceAppAndroidOnly')})`,
            icon: 'i-lucide-folder-sync',
            disabled: !isAndroidDevice.value,
            onSelect: () => triggerGtraceAppSync()
          }
        ]]
      : [])
  ])

  return {
    isSyncingRelay,
    isSyncingMemos,
    isSyncingPlaces,
    isSyncingChrome,
    isSyncingPhotos,
    isAnySyncing,
    isStorageConfigured,
    isAndroidDevice,
    isPhotoUploadModalOpen,
    photoModalEvents,
    syncVersion,
    allSyncMenuItems,
    notifySyncCompleted,
    triggerGtraceAppSync,
    triggerRelaySync,
    triggerTrackStorageSync,
    triggerTimelineStorageSync,
    triggerMemoStorageSync,
    triggerPlaceSync,
    triggerChromeSync,
    triggerS3PhotoScan,
    openPhotoUploadModal
  }
}

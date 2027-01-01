import type { DropdownMenuItem } from '@nuxt/ui'
import type {
  ActivitiesApiResponse,
  PlaceSyncReport,
  RefinedTimelineEvent,
  UserStorageState
} from '#shared/types/domain'

/**
 * 앱 전역 활동 데이터 동기화 Composable
 * - 데스크톱 헤더(#header-actions) 및 모바일 푸터(#footer-actions)의 <GlobalSyncMenu />에서 공통 사용
 * - 동기화 완료 시 syncVersion을 증가시켜 현재 열려 있는 페이지(일기 홈·캘린더·활동 내역)가 즉시 새로고침되도록 연동
 */
export const useActivitySync = () => {
  const { t } = useI18n()
  const { selectedDate } = useSelectedDate()
  const notify = useNotify()
  const confirm = useConfirm()
  const { invalidatePlaceGroups } = useMapBase()

  const isSyncingLocation = useState<boolean>('activity-sync-location', () => false)
  const isSyncingMemos = useState<boolean>('activity-sync-memos', () => false)
  const isSyncingPlaces = useState<boolean>('activity-sync-places', () => false)
  const isSyncingTrace = useState<boolean>('activity-sync-trace', () => false)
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
    isSyncingLocation.value || isSyncingMemos.value || isSyncingPlaces.value || isSyncingTrace.value
  )

  const notifySyncCompleted = () => {
    syncVersion.value += 1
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

    isSyncingLocation.value = true
    try {
      await pullTraceQuietly()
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
      isSyncingLocation.value = false
    }
  }

  const triggerMemoStorageSync = async () => {
    isSyncingMemos.value = true
    try {
      await pullTraceQuietly()
      const res = await $fetch<{ success: boolean, importedCount: number, updatedCount: number, message: string }>('/api/sync/memo-storage', {
        method: 'POST'
      })
      if (res.importedCount + res.updatedCount > 0) {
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

  /** 앱과 장소 이름·그룹을 서로 맞춤. 결과가 없으면 실패한 것 */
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

  /** 앱의 하루 동선(방문 · 거기 붙은 메시지 · 사진)을 끝까지 읽음 */
  const pullTrace = async (date?: string) => {
    let visits = 0
    let linked = 0
    let days = 0
    let badFiles = 0
    for (let round = 0; round < 30; round++) {
      const res = await $fetch<{ changedFiles: number, remainingFiles: number, visitCount: number, linkedCount: number, badFiles: string[] }>(
        '/api/sync/trace', { method: 'POST', body: date ? { date } : {} }
      )
      visits += res.visitCount
      linked += res.linkedCount
      days += res.changedFiles
      badFiles = res.badFiles.length
      if (date || !res.remainingFiles || !res.changedFiles) break
    }
    return { visits, linked, days, badFiles }
  }

  const triggerTraceSync = async (options?: { date?: string }) => {
    isSyncingTrace.value = true
    try {
      const res = await pullTrace(options?.date)
      const summary = res.days > 0 ? t('sync.trace.summary', res) : t('sync.trace.noChanges')
      if (res.badFiles > 0) notify.warning(t('sync.trace.badFiles', { count: res.badFiles }), summary)
      else if (res.days > 0) notify.success(t('sync.trace.success'), summary)
      else notify.info(t('sync.trace.success'), summary)
      if (res.days > 0) notifySyncCompleted()
    } catch (err) {
      notify.fromError(err, t('sync.trace.failed'))
    } finally {
      isSyncingTrace.value = false
    }
  }

  /** 위치 · 메시지를 가져올 때 앱의 동선도 함께 맞춤. 실패해도 본래 동기화는 계속함 */
  const pullTraceQuietly = async () => {
    try {
      const res = await pullTrace()
      if (res.days > 0) notifySyncCompleted()
    } catch (err) {
      console.warn('[sync] trace', err)
    }
  }

  const openPhotoUploadModal = async () => {
    isPhotoUploadModalOpen.value = true
    try {
      const res = await $fetch<ActivitiesApiResponse>('/api/activities', {
        query: {
          type: 'timeline',
          date: selectedDate.value,
          lite: true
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
        label: t('sync.trace.menu'),
        icon: 'i-lucide-route',
        onSelect: () => triggerTraceSync()
      },
      {
        label: t('sync.trace.menuByDate', { date: selectedDate.value }),
        icon: 'i-lucide-calendar-sync',
        onSelect: () => triggerTraceSync({ date: selectedDate.value })
      },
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
        label: t('sync.places.menu'),
        icon: 'i-lucide-map-pinned',
        onSelect: () => {
          void triggerPlaceSync()
        }
      }
    ],
    ...(canUploadPhotos.value
      ? [[
          { label: t('sync.sectionPhotos'), type: 'label' as const },
          {
            label: t('sync.photoUpload'),
            icon: 'i-lucide-upload',
            onSelect: () => openPhotoUploadModal()
          }
        ]]
      : []),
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
    isSyncingLocation,
    isSyncingMemos,
    isSyncingPlaces,
    isSyncingTrace,
    isAnySyncing,
    isStorageConfigured,
    isAndroidDevice,
    isPhotoUploadModalOpen,
    photoModalEvents,
    syncVersion,
    allSyncMenuItems,
    notifySyncCompleted,
    triggerGtraceAppSync,
    triggerTrackStorageSync,
    triggerMemoStorageSync,
    triggerPlaceSync,
    triggerTraceSync,
    openPhotoUploadModal
  }
}

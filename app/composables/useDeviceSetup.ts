/**
 * OwnTracks 기기 연결(QR·.otrc·딥링크) 상태와 동작 — settings/DevicesSection 에서 분리
 * - 기기별 수신 토큰 조회·발급·재발급, 주요 장소(waypoints) 포함 QR 생성, 연결 신호 자동 감지(5초 폴링)
 */
import QRCode from 'qrcode'
import type {
  DeviceSignal,
  DeviceSignalsApiResponse,
  LocationCacheItem,
  LocationCachePageResponse,
  UserDevice
} from '#shared/types/domain'
import {
  buildOwnTracksConfigPayload,
  buildOwnTracksDeepLink,
  buildOwnTracksWaypoints,
  MAX_OWNTRACKS_WAYPOINTS,
  MAX_QR_WAYPOINTS
} from '#shared/utils/owntracksConfig'

export type SetupDevice = Pick<UserDevice, 'id' | 'device_name' | 'owntracks_username' | 'device_id' | 'tracker_id'> & { ingest_token?: string | null }

export interface DeviceSetupOptions {
  /** 관리자에게만 전달되는 공용 수신 토큰 (수동 설정 안내용) */
  sharedToken: () => string
  /** QR 자동 열기 대상 (본인 기기 중 첫 번째) */
  myDevices: () => UserDevice[]
  /** 값이 바뀌면 주요 장소를 다시 불러와 QR 재생성 */
  autoOpenQrTrigger: () => number
  /** 토큰 재발급 등으로 기기 목록을 새로 받아야 할 때 */
  onDevicesChanged: () => void
}

export function useDeviceSetup(options: DeviceSetupOptions) {
  const { t } = useI18n()
  const f = useFormat()
  const notify = useNotify()
  const confirm = useConfirm()

  const { data: signalsData, refresh: refreshSignals, status: signalsStatus } = useLazyFetch<DeviceSignalsApiResponse>('/api/user/devices/signals')

  const { data: exportPlacesData, refresh: refreshExportPlaces } = useLazyFetch<LocationCachePageResponse>('/api/settings/location-cache', {
    key: 'waylog-devices-export-places',
    query: {
      source: 'custom',
      owntracks_export: '1',
      grouped: 'false',
      limit: '100'
    }
  })

  const exportPlaces = computed<LocationCacheItem[]>(() => exportPlacesData.value?.list || [])
  const includedPlaceSummary = computed(() => exportPlaces.value.slice(0, MAX_OWNTRACKS_WAYPOINTS))
  const includeWaypoints = ref(true)
  const isRefreshingQrPlaces = ref(false)
  const qrIncludedWaypointCount = ref(0)
  const qrWaypointsFallback = ref(false)

  const detectedSignals = computed<DeviceSignal[]>(() => signalsData.value?.signals || [])
  const isLoadingSignals = computed(() => signalsStatus.value === 'pending')

  const activeSetupDevice = ref<SetupDevice | null>(null)
  const isIssuingToken = ref(false)
  const qrDataUrl = ref('')

  const formatSignalTimeAgo = (sig: DeviceSignal | null | undefined): string =>
    (sig?.timestamp ? f.relative(sig.timestamp) : '') || sig?.timeAgo || ''

  const formatSignalTimestamp = (sig: DeviceSignal | null | undefined): string =>
    (sig?.timestamp ? f.dateTime(sig.timestamp) : '') || sig?.timestampKst || ''

  const buildIngestUrl = (token?: string | null) => {
    const suffix = token ? `/api/owntracks/push?token=${token}` : '/api/owntracks/push'
    return typeof window !== 'undefined' ? `${window.location.origin}${suffix}` : suffix
  }

  // 수동 설정 안내용 URL: 열려 있는 기기의 토큰 → (관리자만) 공용 토큰 → 토큰 없는 주소
  const owntracksDirectUrl = computed(() =>
    buildIngestUrl(activeSetupDevice.value?.ingest_token || options.sharedToken().trim() || null)
  )
  const hasIngestTokenInGuide = computed(() =>
    Boolean(activeSetupDevice.value?.ingest_token || options.sharedToken().trim())
  )

  const copyOwntracksUrl = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(owntracksDirectUrl.value)
      notify.success(t('settings.relay.toast.copiedTitle'), t('settings.relay.toast.owntracksUrlCopied'))
    }
  }

  const buildDeviceConfig = (
    dev: Pick<SetupDevice, 'owntracks_username' | 'device_id' | 'tracker_id' | 'ingest_token'>,
    options?: { forQr?: boolean, maxWaypoints?: number }
  ) => {
    const limit = options?.maxWaypoints ?? (options?.forQr ? MAX_QR_WAYPOINTS : MAX_OWNTRACKS_WAYPOINTS)
    const canAttachWaypoints = includeWaypoints.value
      && exportPlaces.value.length > 0
      && limit > 0

    return buildOwnTracksConfigPayload({
      url: buildIngestUrl(dev.ingest_token),
      username: dev.owntracks_username || 'user',
      deviceId: dev.device_id || 'phone',
      trackerId: dev.tracker_id || 'GL',
      waypoints: canAttachWaypoints ? buildOwnTracksWaypoints(exportPlaces.value.slice(0, limit)) : undefined
    })
  }

  const activeSetupDeepLink = computed(() => {
    if (!activeSetupDevice.value) return ''
    return buildOwnTracksDeepLink(buildDeviceConfig(activeSetupDevice.value, { forQr: false }))
  })

  const getDeviceSignal = (dev: Pick<UserDevice, 'tracker_id' | 'owntracks_username' | 'device_id'>): DeviceSignal | null => {
    if (!detectedSignals.value || detectedSignals.value.length === 0) return null
    const devTid = (dev.tracker_id || '').toLowerCase()
    const devUser = (dev.owntracks_username || '').toLowerCase()
    const devDev = (dev.device_id || '').toLowerCase()

    return detectedSignals.value.find((s) => {
      if (devTid && s.tid && s.tid.toLowerCase() === devTid) return true
      if (devUser && devDev && s.username.toLowerCase() === devUser && s.deviceId.toLowerCase() === devDev) return true
      return false
    }) || null
  }

  const activeSetupSignal = computed(() =>
    activeSetupDevice.value ? getDeviceSignal(activeSetupDevice.value) : null
  )

  // 연결 대기 중 5초 간격 자동 폴링 (연결되거나 패널 닫으면 즉시 해제)
  let pollTimer: ReturnType<typeof setInterval> | null = null

  const stopSignalPolling = () => {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  const startSignalPolling = () => {
    stopSignalPolling()
    pollTimer = setInterval(() => {
      if (!activeSetupDevice.value || activeSetupSignal.value) {
        stopSignalPolling()
        return
      }
      refreshSignals()
    }, 5000)
  }

  const generateQrForDevice = async (dev: SetupDevice) => {
    const targetCount = includeWaypoints.value
      ? Math.min(exportPlaces.value.length, MAX_QR_WAYPOINTS)
      : 0

    qrWaypointsFallback.value = false
    qrIncludedWaypointCount.value = 0

    // 최대 10개 주요 장소를 QR에 포함 시도 (매우 긴 한글 이름으로 QR v40 용량 초과 시에만 안전하게 개수 축소)
    for (let count = targetCount; count >= 0; count--) {
      try {
        const payload = buildDeviceConfig(dev, { forQr: true, maxWaypoints: count })
        const deepLink = buildOwnTracksDeepLink(payload)
        qrDataUrl.value = await QRCode.toDataURL(deepLink, {
          width: 260,
          margin: 1,
          errorCorrectionLevel: count > 5 ? 'L' : 'M'
        })
        qrIncludedWaypointCount.value = payload.waypoints?.length || 0
        qrWaypointsFallback.value = includeWaypoints.value && count < targetCount
        return
      } catch {
        if (count === 0) {
          qrDataUrl.value = ''
        }
      }
    }
  }

  watch([activeSetupDevice, includeWaypoints, exportPlaces], async ([dev]) => {
    if (!dev || !dev.ingest_token) {
      qrDataUrl.value = ''
      qrIncludedWaypointCount.value = 0
      qrWaypointsFallback.value = false
      stopSignalPolling()
      return
    }
    await generateQrForDevice(dev)
    if (!activeSetupSignal.value) {
      startSignalPolling()
    }
  }, { deep: true })

  watch(activeSetupSignal, (sig) => {
    if (sig) {
      stopSignalPolling()
    }
  })

  const reapplyPlacesToActiveQr = async (showToast = false) => {
    isRefreshingQrPlaces.value = true
    try {
      await refreshExportPlaces()
      includeWaypoints.value = true

      if (!activeSetupDevice.value) {
        const preferred = options.myDevices()[0]
        if (preferred) {
          await openSetupPanel(preferred, { skipPlacesRefresh: true })
        }
      } else {
        await generateQrForDevice(activeSetupDevice.value)
      }

      if (showToast) {
        const count = Math.min(exportPlaces.value.length, MAX_OWNTRACKS_WAYPOINTS)
        notify.success(
          t('settings.devices.quick.reapplyQrSuccessTitle'),
          activeSetupDevice.value
            ? t('settings.devices.quick.reapplyQrSuccessDesc', {
                name: activeSetupDevice.value.device_name,
                count
              })
            : t('settings.devices.quick.reapplyQrNoDeviceDesc', { count })
        )
      }
    } finally {
      isRefreshingQrPlaces.value = false
    }
  }

  watch(
    () => options.autoOpenQrTrigger(),
    (trigger) => {
      if (trigger && trigger > 0) {
        reapplyPlacesToActiveQr(true)
      }
    },
    { immediate: true }
  )

  onMounted(() => {
    if (!options.autoOpenQrTrigger()) {
      refreshExportPlaces()
    }
  })

  onBeforeUnmount(() => {
    stopSignalPolling()
  })

  // 기기 수신 토큰 조회·발급 (예전에 등록해 토큰이 없는 기기는 이때 발급)
  const fetchDeviceToken = async (deviceId: string, regenerate = false) => {
    const res = await $fetch<{ token: string }>(`/api/user/devices/${encodeURIComponent(deviceId)}/token`, {
      method: 'POST',
      body: { regenerate }
    })
    return res.token
  }

  const openSetupPanel = async (dev: SetupDevice, options: { skipPlacesRefresh?: boolean } = {}) => {
    isIssuingToken.value = true
    try {
      const [token] = await Promise.all([
        dev.ingest_token ? Promise.resolve(dev.ingest_token) : fetchDeviceToken(dev.id),
        options.skipPlacesRefresh ? Promise.resolve() : refreshExportPlaces()
      ])
      activeSetupDevice.value = {
        id: dev.id,
        device_name: dev.device_name,
        owntracks_username: dev.owntracks_username,
        device_id: dev.device_id,
        tracker_id: dev.tracker_id,
        ingest_token: token
      }
      refreshSignals()
    } catch (err) {
      notify.fromError(err, t('settings.devices.token.issueFailedTitle'))
    } finally {
      isIssuingToken.value = false
    }
  }

  const regenerateActiveDeviceToken = async () => {
    const dev = activeSetupDevice.value
    if (!dev) return
    const ok = await confirm({
      title: t('settings.devices.token.regenerateConfirmTitle'),
      description: t('settings.devices.token.regenerateConfirmDesc', { name: dev.device_name }),
      confirmLabel: t('settings.devices.token.regenerateButton'),
      destructive: true
    })
    if (!ok) return
    isIssuingToken.value = true
    try {
      const token = await fetchDeviceToken(dev.id, true)
      activeSetupDevice.value = { ...dev, ingest_token: token }
      options.onDevicesChanged()
      notify.success(t('settings.devices.token.regeneratedTitle'), t('settings.devices.token.regeneratedDesc'))
    } catch (err) {
      notify.fromError(err, t('settings.devices.token.issueFailedTitle'))
    } finally {
      isIssuingToken.value = false
    }
  }

  const closeSetupPanel = () => {
    activeSetupDevice.value = null
    stopSignalPolling()
  }

  const downloadOtrcFile = (dev: SetupDevice) => {
    const payload = buildDeviceConfig(dev, { forQr: false })
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const filename = `glog-${payload.username}-${payload.deviceId}.otrc`
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)

    const waypointCount = payload.waypoints?.length || 0
    notify.success(
      t('settings.devices.quick.otrcDownloadedTitle'),
      waypointCount > 0
        ? t('settings.devices.quick.otrcDownloadedWithPlacesDesc', { filename, count: waypointCount })
        : t('settings.devices.quick.otrcDownloadedDesc', { filename })
    )
  }

  return {
    refreshSignals,
    refreshExportPlaces,
    exportPlaces,
    includedPlaceSummary,
    includeWaypoints,
    isRefreshingQrPlaces,
    qrIncludedWaypointCount,
    qrWaypointsFallback,
    detectedSignals,
    isLoadingSignals,
    activeSetupDevice,
    isIssuingToken,
    qrDataUrl,
    formatSignalTimeAgo,
    formatSignalTimestamp,
    buildIngestUrl,
    owntracksDirectUrl,
    hasIngestTokenInGuide,
    copyOwntracksUrl,
    buildDeviceConfig,
    activeSetupDeepLink,
    getDeviceSignal,
    activeSetupSignal,
    stopSignalPolling,
    startSignalPolling,
    generateQrForDevice,
    reapplyPlacesToActiveQr,
    fetchDeviceToken,
    openSetupPanel,
    regenerateActiveDeviceToken,
    closeSetupPanel,
    downloadOtrcFile
  }
}

import dayjs from 'dayjs'
import type { ExportPoint } from '#shared/utils/exportData'
import { buildGpsTrack } from '#shared/utils/gpsTrack'

interface ExportLocationsResponse {
  count: number
  hasMore: boolean
  next: number | null
  points: ExportPoint[]
}

const ALL_DEVICES = 'all'

/** 활동 > GPS: 헤더 날짜(구간)의 GPS 원본과 튄 점을 뺀 경로 */
export function useGpsTrack(date: Ref<string>, fromDate: Ref<string>) {
  const { t } = useI18n()
  const { syncVersion } = useActivitySync()

  const query = computed(() => {
    const to = date.value || dayjs().format('YYYY-MM-DD')
    return { from: fromDate.value || to, to, format: 'json', limit: 5000 }
  })
  const { data, pending, refresh } = useLazyFetch<ExportLocationsResponse>('/api/export/locations', { query })
  watch(syncVersion, () => {
    refresh()
  })

  const points = computed(() => data.value?.points || [])
  const deviceOptions = computed(() => [
    { label: t('activity.gps.allDevices'), value: ALL_DEVICES },
    ...[...new Set(points.value.map(p => p.device).filter(Boolean))].map(name => ({ label: name, value: name }))
  ])
  const selectedDevice = ref(ALL_DEVICES)
  watch(deviceOptions, (options) => {
    if (!options.some(o => o.value === selectedDevice.value)) selectedDevice.value = ALL_DEVICES
  })

  const track = computed(() => buildGpsTrack(
    selectedDevice.value === ALL_DEVICES ? points.value : points.value.filter(p => p.device === selectedDevice.value)
  ))
  /** 하루를 넘으면 시각에 날짜도 함께 표시 */
  const isMultiDay = computed(() => {
    const list = track.value
    return list.length > 1 && list[list.length - 1]!.ms - list[0]!.ms > 26 * 3600_000
  })

  return { data, pending, refresh, track, isMultiDay, deviceOptions, selectedDevice }
}

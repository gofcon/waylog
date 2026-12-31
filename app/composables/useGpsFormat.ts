import type { TrackPoint } from '#shared/utils/gpsTrack'

/** GPS 화면의 거리 · 속도 · 시간 표시 */
export function useGpsFormat() {
  const { t } = useI18n()
  const f = useFormat()

  const distance = (meters: number) => meters < 1000
    ? t('activity.gps.value.meters', { meters: f.number(Math.round(meters)) })
    : t('activity.gps.value.km', { km: f.number(meters / 1000, { maximumFractionDigits: 1 }) })
  const meters = (value: number) => t('activity.gps.value.meters', { meters: f.number(Math.round(value)) })
  const percent = (value: number) => t('activity.gps.value.percent', { percent: Math.round(value) })
  const speed = (kmh: number, estimated = false) =>
    t(estimated ? 'activity.gps.value.estimatedKmh' : 'activity.gps.value.kmh', { speed: f.number(Math.round(kmh)) })
  const pointSpeed = (point: TrackPoint) => point.speedKmh === null ? '' : speed(point.speedKmh, point.speedEstimated)
  const duration = (minutes: number) => {
    const hours = Math.floor(minutes / 60)
    const rest = Math.round(minutes % 60)
    if (!hours) return t('activity.gps.value.minutes', { minutes: rest })
    return rest ? t('activity.gps.value.hoursMinutes', { hours, minutes: rest }) : t('activity.gps.value.hours', { hours })
  }

  return { distance, meters, percent, speed, pointSpeed, duration }
}

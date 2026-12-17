export type NodeMarkerShape = 'square' | 'diamond' | 'circle'

export interface NodeColorInfo {
  color: string
  badgeBg: string
  badgeText: string
  label: string
  desc: string
  isRed: boolean
  durationMinutes: number
  isActivity?: boolean
  shape: NodeMarkerShape
  activityType?: string | null
  activityLabel?: string
  icon?: string
}

/** vue-i18n `t` 와 호환되는 번역 함수 */
export type NodeLabelTranslate = (key: string, params?: Record<string, unknown>) => string

const activityLabelMap: Record<string, { labelKey: string, icon: string }> = {
  IN_BUS: { labelKey: 'vehicle', icon: 'i-lucide-car' },
  IN_PASSENGER_VEHICLE: { labelKey: 'vehicle', icon: 'i-lucide-car' },
  WALKING: { labelKey: 'walking', icon: 'i-lucide-footprints' },
  CYCLING: { labelKey: 'cycling', icon: 'i-lucide-bike' },
  IN_SUBWAY: { labelKey: 'subway', icon: 'i-lucide-train' },
  IN_TRAIN: { labelKey: 'train', icon: 'i-lucide-train' },
  MOTORCYCLING: { labelKey: 'motorcycle', icon: 'i-lucide-bike' },
  FLYING: { labelKey: 'flight', icon: 'i-lucide-plane' }
}

/**
 * 개인 색상(Hex)을 체류 시간에 따라 연하게(양수: 흰색 혼합) 또는 진하게(음수: 검정 혼합) 보정
 */
export function shadeHexColor(hex: string, amount: number): string {
  const clean = String(hex || '').trim().replace(/^#/, '')
  const normalized = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return hex

  const r = parseInt(normalized.slice(0, 2), 16)
  const g = parseInt(normalized.slice(2, 4), 16)
  const b = parseInt(normalized.slice(4, 6), 16)
  const clamped = Math.max(-0.6, Math.min(0.7, amount))

  const adjust = (ch: number) => {
    const next = clamped >= 0
      ? Math.round(ch + (255 - ch) * clamped)
      : Math.round(ch * (1 + clamped))
    return Math.max(0, Math.min(255, next)).toString(16).padStart(2, '0')
  }

  return `#${adjust(r)}${adjust(g)}${adjust(b)}`
}

/**
 * 노드 시각 표현 기준:
 * - 색상(Color): 개인 색상(사용자/기기별 대표 색상)으로 통일하여 누가 이동했는지 즉시 인식
 *   (방문 장소는 체류 시간이 짧을수록 연하고 길수록 진해지는 5단계 명도 그라데이션 적용)
 * - 모양(Shape): 활동 유형 구분
 *   1) 출발/도착 (시작·끝 노드): 둥근 사각형 ('square')
 *   2) 이동 구간 (차량·도보 등): 마름모 ('diamond')
 *   3) 방문 장소 (체류): 원형 ('circle')
 */
export function getNodeColorInfo(
  t: NodeLabelTranslate,
  isStart: boolean,
  isEnd: boolean,
  durationMinutes?: number | null,
  isActivity?: boolean,
  activityType?: string | null,
  distanceMeters?: number | null,
  customPersonalColor?: { color: string, badgeBg?: string } | null,
  deviceColor?: string | null
): NodeColorInfo {
  const k = (key: string, params?: Record<string, unknown>) => t(`activity.node.${key}`, params)
  const mins = durationMinutes ?? 0
  const actInfo = activityType ? activityLabelMap[activityType] : null
  const actLabel = actInfo ? k(`transport.${actInfo.labelKey}`) : (isActivity ? k('transport.move') : '')
  const actIcon = actInfo?.icon || (isActivity ? 'i-lucide-navigation' : 'i-lucide-map-pin')
  const distText = distanceMeters && distanceMeters > 0
    ? ` ${k('distance', { km: (distanceMeters / 1000).toFixed(1) })}`
    : ''
  const takenText = mins > 0 ? ` · ${k('minutesTaken', { minutes: mins })}` : ''

  const personalColor = (deviceColor && deviceColor.trim()) || customPersonalColor?.color || '#4f46e5'
  const personalBadgeBg = customPersonalColor?.badgeBg || 'bg-indigo-600'

  // 1. 출발 / 도착 노드 → 둥근 사각형 (square) + 개인 색상
  if (isStart || isEnd) {
    const isBoth = isStart && isEnd
    const baseLabel = k(isBoth ? 'startEnd' : isStart ? 'start' : 'end')
    let label = baseLabel
    let badgeText = baseLabel
    let desc = k(isBoth ? 'onlyPlace' : isStart ? 'startPlace' : 'endPlace')

    if (isActivity) {
      label = k('withMode', { label: baseLabel, mode: actLabel })
      badgeText = k('badgeWithMode', { label: baseLabel, mode: actLabel })
      desc = `${k(isStart ? 'startMove' : 'endMove', { mode: actLabel })}${distText}${takenText}`
    } else if (mins > 0) {
      desc += ` · ${k('stayed', { duration: k('minutes', { minutes: mins }) })}`
    }

    return {
      color: personalColor,
      badgeBg: personalBadgeBg,
      badgeText,
      label,
      desc,
      isRed: false,
      durationMinutes: mins,
      isActivity: Boolean(isActivity),
      shape: 'square',
      activityType: activityType || null,
      activityLabel: actLabel,
      icon: isActivity ? actIcon : (isStart ? 'i-lucide-flag' : 'i-lucide-map-pin-check')
    }
  }

  // 2. 중간 이동(Activity) 노드 → 마름모 (diamond) + 개인 색상
  if (isActivity) {
    return {
      color: personalColor,
      badgeBg: personalBadgeBg,
      badgeText: mins > 0 ? k('moveMinutes', { mode: actLabel, minutes: mins }) : k('move', { mode: actLabel }),
      label: k('moveLabel', { mode: actLabel }),
      desc: `${k('move', { mode: actLabel })}${distText}${takenText}`,
      isRed: false,
      durationMinutes: mins,
      isActivity: true,
      shape: 'diamond',
      activityType: activityType || null,
      activityLabel: actLabel,
      icon: actIcon
    }
  }

  // 3. 중간 방문 장소(Visit) 노드 → 원형 (circle) + 개인 색상의 체류 시간별 5단계 명도 그라데이션
  const durationText = (() => {
    if (mins < 60) return k('minutes', { minutes: mins })
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return m > 0 ? k('hoursMinutes', { hours: h, minutes: m }) : k('hours', { hours: h })
  })()

  let badgeText = k('visit.badge')
  let label = k('visit.label')
  let desc = k('visit.noDuration')
  let visitColor = shadeHexColor(personalColor, 0.34)

  const visitTier = mins <= 0
    ? null
    : mins < 15
      ? { key: 'brief', shade: 0.42 }
      : mins < 30
        ? { key: 'short', shade: 0.28 }
        : mins < 60
          ? { key: 'medium', shade: 0.14 }
          : mins < 180
            ? { key: 'long', shade: 0 }
            : { key: 'longest', shade: -0.26 }

  if (visitTier) {
    badgeText = durationText
    label = k(`visit.${visitTier.key}`)
    desc = k('stayed', { duration: durationText })
    visitColor = visitTier.shade === 0 ? personalColor : shadeHexColor(personalColor, visitTier.shade)
  }

  return {
    color: visitColor,
    badgeBg: personalBadgeBg,
    badgeText,
    label,
    desc,
    isRed: false,
    durationMinutes: mins,
    isActivity: false,
    shape: 'circle',
    icon: 'i-lucide-map-pin'
  }
}

/**
 * Leaflet divIcon용 모양별(사각형·마름모·원형) 마커 HTML 생성
 */
export function buildLeafletNodeMarkerHtml(options: {
  label: string | number
  color: string
  shape: NodeMarkerShape
  size?: number
  isSelected?: boolean
  title?: string
  draggable?: boolean
}): string {
  const size = options.size ?? 24
  const isDiamond = options.shape === 'diamond'
  const isSquare = options.shape === 'square'
  const boxSize = isDiamond ? Math.round(size * 0.84) : size
  const borderRadius = isSquare ? '6px' : isDiamond ? '4px' : '50%'
  const borderStyle = options.isSelected ? '3px solid #f59e0b' : '2px solid white'
  const fontSize = Math.max(9, Math.round(size * 0.46))
  const cursor = options.draggable ? 'grab' : 'pointer'
  const scaleTransform = options.isSelected ? 'scale(1.25)' : ''
  const rotateTransform = isDiamond ? 'rotate(45deg)' : ''
  const combinedTransform = [rotateTransform, scaleTransform].filter(Boolean).join(' ')
  const innerTransform = isDiamond ? 'transform: rotate(-45deg);' : ''
  const zIndexStyle = options.isSelected ? 'z-index: 1000;' : ''

  return `
    <div style="
      width: ${size}px;
      height: ${size}px;
      display: flex;
      align-items: center;
      justify-content: center;
      ${zIndexStyle}
    " title="${options.title || ''}">
      <div style="
        background-color: ${options.color};
        width: ${boxSize}px;
        height: ${boxSize}px;
        border-radius: ${borderRadius};
        border: ${borderStyle};
        box-shadow: 0 3px 6px rgba(0,0,0,0.35);
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        font-size: ${fontSize}px;
        font-weight: 800;
        cursor: ${cursor};
        user-select: none;
        transition: transform 0.2s ease, box-shadow 0.2s ease;
        ${combinedTransform ? `transform: ${combinedTransform};` : ''}
      ">
        <span style="display: inline-flex; align-items: center; justify-content: center; line-height: 1; ${innerTransform}">${options.label}</span>
      </div>
    </div>
  `
}

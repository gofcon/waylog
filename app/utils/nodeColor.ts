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

const activityLabelMap: Record<string, { label: string, icon: string }> = {
  IN_BUS: { label: '차량', icon: 'i-lucide-car' },
  IN_PASSENGER_VEHICLE: { label: '차량', icon: 'i-lucide-car' },
  WALKING: { label: '도보', icon: 'i-lucide-footprints' },
  CYCLING: { label: '자전거', icon: 'i-lucide-bike' },
  IN_SUBWAY: { label: '지하철', icon: 'i-lucide-train' },
  IN_TRAIN: { label: '기차', icon: 'i-lucide-train' },
  MOTORCYCLING: { label: '오토바이', icon: 'i-lucide-bike' },
  FLYING: { label: '비행기', icon: 'i-lucide-plane' }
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
  isStart: boolean,
  isEnd: boolean,
  durationMinutes?: number | null,
  isActivity?: boolean,
  activityType?: string | null,
  distanceMeters?: number | null,
  customPersonalColor?: { color: string, badgeBg?: string } | null,
  deviceColor?: string | null
): NodeColorInfo {
  const mins = durationMinutes ?? 0
  const actInfo = activityType ? activityLabelMap[activityType] : null
  const actLabel = actInfo?.label || (isActivity ? '이동' : '')
  const actIcon = actInfo?.icon || (isActivity ? 'i-lucide-navigation' : 'i-lucide-map-pin')
  const distText = distanceMeters && distanceMeters > 0
    ? ` (${(distanceMeters / 1000).toFixed(1)}km)`
    : ''

  const personalColor = (deviceColor && deviceColor.trim()) || customPersonalColor?.color || '#4f46e5'
  const personalBadgeBg = customPersonalColor?.badgeBg || 'bg-indigo-600'

  // 1. 출발 / 도착 노드 → 둥근 사각형 (square) + 개인 색상
  if (isStart || isEnd) {
    const isBoth = isStart && isEnd
    let label = isBoth ? '출발/도착' : isStart ? '출발' : '도착'
    let badgeText = label
    let desc = isBoth
      ? '당일 유일 장소'
      : isStart
        ? '당일 출발 장소'
        : '당일 도착 장소'

    if (isActivity) {
      label = isBoth ? `출발/도착 (${actLabel})` : isStart ? `출발 (${actLabel})` : `도착 (${actLabel})`
      badgeText = isBoth ? `출발/도착 · ${actLabel}` : isStart ? `출발 · ${actLabel}` : `도착 · ${actLabel}`
      desc = `${isStart ? '당일 출발' : '당일 도착'} ${actLabel} 이동${distText}${mins > 0 ? ` · ${mins}분 소요` : ''}`
    } else if (mins > 0) {
      desc += ` · ${mins}분 체류`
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
    const badgeText = mins > 0 ? `${actLabel} ${mins}분` : `${actLabel} 이동`
    return {
      color: personalColor,
      badgeBg: personalBadgeBg,
      badgeText,
      label: `이동 (${actLabel})`,
      desc: `${actLabel} 이동${distText}${mins > 0 ? ` · ${mins}분 소요` : ''}`,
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
  let badgeText = '방문'
  let label = '방문 장소'
  let desc = '방문 장소 (머문 시간 미기록)'
  let visitColor = shadeHexColor(personalColor, 0.34)

  if (mins > 0 && mins < 15) {
    badgeText = `${mins}분`
    label = '잠시 방문 (<15분)'
    desc = `${mins}분 체류`
    visitColor = shadeHexColor(personalColor, 0.42)
  } else if (mins >= 15 && mins < 30) {
    badgeText = `${mins}분`
    label = '단기 체류 (15~30분)'
    desc = `${mins}분 체류`
    visitColor = shadeHexColor(personalColor, 0.28)
  } else if (mins >= 30 && mins < 60) {
    badgeText = `${mins}분`
    label = '보통 체류 (30분~1시간)'
    desc = `${mins}분 체류`
    visitColor = shadeHexColor(personalColor, 0.14)
  } else if (mins >= 60 && mins < 180) {
    const h = Math.floor(mins / 60)
    const m = mins % 60
    const text = h > 0 && m > 0 ? `${h}시간 ${m}분` : `${h}시간`
    badgeText = text
    label = '장기 체류 (1~3시간)'
    desc = `${text} 체류`
    visitColor = personalColor
  } else if (mins >= 180) {
    const h = Math.floor(mins / 60)
    const m = mins % 60
    const text = h > 0 && m > 0 ? `${h}시간 ${m}분` : `${h}시간`
    badgeText = text
    label = '최장 체류 (3시간+)'
    desc = `${text} 체류`
    visitColor = shadeHexColor(personalColor, -0.26)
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

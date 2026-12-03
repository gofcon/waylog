export interface NodeColorInfo {
  color: string;
  badgeBg: string;
  badgeText: string;
  label: string;
  desc: string;
  isRed: boolean;
  durationMinutes: number;
  isActivity?: boolean;
  activityType?: string | null;
  activityLabel?: string;
  icon?: string;
}

const activityLabelMap: Record<string, { label: string; icon: string }> = {
  IN_BUS: { label: '차량', icon: 'i-lucide-car' },
  IN_PASSENGER_VEHICLE: { label: '차량', icon: 'i-lucide-car' },
  WALKING: { label: '도보', icon: 'i-lucide-footprints' },
  CYCLING: { label: '자전거', icon: 'i-lucide-bike' },
  IN_SUBWAY: { label: '지하철', icon: 'i-lucide-train' },
  IN_TRAIN: { label: '기차', icon: 'i-lucide-train' },
  MOTORCYCLING: { label: '오토바이', icon: 'i-lucide-bike' },
  FLYING: { label: '비행기', icon: 'i-lucide-plane' }
};

/**
 * 노드 번호의 색상 및 배지 부여 기준:
 * 1. 일별 시작 노드(출발) 및 끝 노드(도착): 빨간색 (#ef4444)
 * 2. 중간 이동(Activity) 노드: 테마 설정 색상(오렌지/초록 등) 및 이동 수단(차량, 도보 등) 배지
 * 3. 중간 체류(Visit) 노드: 머문 시간(체류 시간)에 비례하는 5단계 남색(Navy) 그라데이션
 *    - 1단계 (15분 미만): 연한 남색 (#818cf8, Indigo 400) - 잠시 정차/단기 경유
 *    - 2단계 (15분~30분): 기본 남색 (#6366f1, Indigo 500) - 카페/간단한 볼일
 *    - 3단계 (30분~1시간): 선명한 딥남색 (#4f46e5, Indigo 600) - 식사/일반 방문
 *    - 4단계 (1시간~3시간): 진한 남색 (#3730a3, Indigo 800) - 쇼핑/문화생활/주요 활동
 *    - 5단계 (3시간 이상): 가장 깊은 미드나잇 남색 (#1e1b4b, Indigo 950) - 직장/집/장기 거점
 */
export function getNodeColorInfo(
  isStart: boolean,
  isEnd: boolean,
  durationMinutes?: number | null,
  isActivity?: boolean,
  activityType?: string | null,
  distanceMeters?: number | null,
  customActivityColor?: { color: string; badgeBg: string } | null
): NodeColorInfo {
  const mins = durationMinutes ?? 0;
  const actInfo = activityType ? activityLabelMap[activityType] : null;
  const actLabel = actInfo?.label || (isActivity ? '이동' : '');
  const actIcon = actInfo?.icon || (isActivity ? 'i-lucide-navigation' : 'i-lucide-map-pin');
  const distText = distanceMeters && distanceMeters > 0
    ? ` (${(distanceMeters / 1000).toFixed(1)}km)`
    : '';

  // 1. 일별 시작 노드 또는 끝 노드는 빨간색 (#ef4444)
  if (isStart || isEnd) {
    const isBoth = isStart && isEnd;
    let label = isBoth ? '시작/도착' : isStart ? '출발' : '도착';
    let badgeText = label;
    let desc = isBoth
      ? '당일 유일 장소 (빨간색)'
      : isStart
      ? '당일 시작 장소 (빨간색)'
      : '당일 마지막 장소 (빨간색)';

    if (isActivity) {
      label = isBoth ? `시작/도착 (${actLabel})` : isStart ? `출발 (${actLabel})` : `도착 (${actLabel})`;
      badgeText = isBoth ? `시작/도착 · ${actLabel}` : isStart ? `출발 · ${actLabel}` : `도착 · ${actLabel}`;
      desc = `${isStart ? '당일 출발' : '당일 도착'} ${actLabel} 이동${distText}${mins > 0 ? ` · ${mins}분 소요` : ''}`;
    } else if (mins > 0) {
      desc += ` · ${mins}분 체류`;
    }

    return {
      color: '#ef4444',
      badgeBg: 'bg-rose-500',
      badgeText,
      label,
      desc,
      isRed: true,
      durationMinutes: mins,
      isActivity: Boolean(isActivity),
      activityType: activityType || null,
      activityLabel: actLabel,
      icon: actIcon
    };
  }

  // 2. 중간 이동(Activity) 노드: 테마 설정 색상 (기본값: 고대비 오렌지 #c2410c, Orange 700)
  if (isActivity) {
    const actColor = customActivityColor?.color || '#c2410c';
    const actBadgeBg = customActivityColor?.badgeBg || 'bg-orange-700';
    const badgeText = mins > 0 ? `${actLabel} ${mins}분` : `${actLabel} 이동`;
    return {
      color: actColor,
      badgeBg: actBadgeBg,
      badgeText,
      label: `이동 (${actLabel})`,
      desc: `${actLabel} 이동${distText}${mins > 0 ? ` · ${mins}분 소요` : ''}`,
      isRed: false,
      durationMinutes: mins,
      isActivity: true,
      activityType: activityType || null,
      activityLabel: actLabel,
      icon: actIcon
    };
  }

  // 3. 중간 체류(Visit) 노드: 머문 시간에 비례하는 남색(Navy) 단계
  if (mins === 0) {
    return {
      color: '#64748b', // Slate 500
      badgeBg: 'bg-slate-500',
      badgeText: '방문',
      label: '방문 장소',
      desc: '방문 장소 (머문 시간 미기록)',
      isRed: false,
      durationMinutes: 0,
      isActivity: false,
      icon: 'i-lucide-map-pin'
    };
  }

  if (mins < 15) {
    return {
      color: '#818cf8', // Indigo 400
      badgeBg: 'bg-indigo-400',
      badgeText: `${mins}분`,
      label: '잠시 방문 (<15분)',
      desc: `${mins}분 체류 (연한 남색)`,
      isRed: false,
      durationMinutes: mins,
      isActivity: false,
      icon: 'i-lucide-map-pin'
    };
  } else if (mins < 30) {
    return {
      color: '#6366f1', // Indigo 500
      badgeBg: 'bg-indigo-500',
      badgeText: `${mins}분`,
      label: '단기 체류 (15~30분)',
      desc: `${mins}분 체류 (기본 남색)`,
      isRed: false,
      durationMinutes: mins,
      isActivity: false,
      icon: 'i-lucide-map-pin'
    };
  } else if (mins < 60) {
    return {
      color: '#4f46e5', // Indigo 600
      badgeBg: 'bg-indigo-600',
      badgeText: `${mins}분`,
      label: '보통 체류 (30분~1시간)',
      desc: `${mins}분 체류 (선명한 딥남색)`,
      isRed: false,
      durationMinutes: mins,
      isActivity: false,
      icon: 'i-lucide-map-pin'
    };
  } else if (mins < 180) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const text = h > 0 && m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
    return {
      color: '#3730a3', // Indigo 800
      badgeBg: 'bg-indigo-800',
      badgeText: text,
      label: '장기 체류 (1~3시간)',
      desc: `${text} 체류 (진한 남색)`,
      isRed: false,
      durationMinutes: mins,
      isActivity: false,
      icon: 'i-lucide-map-pin'
    };
  } else {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const text = h > 0 && m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
    return {
      color: '#1e1b4b', // Indigo 950
      badgeBg: 'bg-indigo-950',
      badgeText: text,
      label: '최장 체류 (3시간+)',
      desc: `${text} 체류 (가장 깊은 남색)`,
      isRed: false,
      durationMinutes: mins,
      isActivity: false,
      icon: 'i-lucide-map-pin'
    };
  }
}

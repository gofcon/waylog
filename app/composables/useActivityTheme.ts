import { authClient } from '~/utils/auth-client'
import { DEFAULT_PERSONAL_COLOR, isHexColor } from '#shared/utils/personalColor'

/** 사용자가 고르는 개인 색 (화면에는 style 바인딩으로 HEX 를 그대로 사용) */
export interface ActivityColorOption {
  id: string
  color: string
}

const DEFAULT_ACTIVITY_COLOR: ActivityColorOption = {
  id: 'indigo',
  color: DEFAULT_PERSONAL_COLOR
}

export const ACTIVITY_COLOR_PRESETS: ActivityColorOption[] = [
  DEFAULT_ACTIVITY_COLOR,
  { id: 'orange', color: '#c2410c' },
  { id: 'emerald', color: '#059669' },
  { id: 'sky', color: '#0284c7' },
  { id: 'violet', color: '#7c3aed' },
  { id: 'rose', color: '#e11d48' },
  { id: 'amber', color: '#b45309' }
]

const LEGACY_HEX_TO_PRESET_ID: Record<string, string> = {
  '#10b981': 'emerald',
  '#f43f5e': 'rose',
  '#f59e0b': 'amber',
  '#9333ea': 'violet',
  '#6366f1': 'indigo'
}

export function resolveActivityColorPreset(idOrHex?: string | null): ActivityColorOption | null {
  const raw = String(idOrHex || '').trim().toLowerCase()
  if (!raw) return null
  const aliased = LEGACY_HEX_TO_PRESET_ID[raw] || raw
  return ACTIVITY_COLOR_PRESETS.find(p => p.id === aliased || p.color.toLowerCase() === aliased) || null
}

/**
 * 내 개인 색 (사용자마다 하나, 서버 user.color)
 * - 로그인 세션에 함께 오므로 따로 조회하지 않음. 없으면 기본 색
 * - 기록 · 지도는 서버가 붙여 보내는 주인 색(device_color)을 쓰고, 이 값은 대체 색 · 설정 화면용
 */
export function useActivityTheme() {
  const session = authClient.useSession()
  // 저장 직후 세션을 다시 받기 전까지 바로 보이게
  const savedColor = useState<string | null>('personal_color_saved', () => null)
  // 아직 개인 색을 고른 적 없는 사용자(user.color 비어 있음): 서버가 기록에 쓰는 예전 기기 색으로 맞춤
  const legacyColor = useState<string | null>('personal_color_legacy', () => null)

  const currentColor = computed<ActivityColorOption>(() => {
    const raw = savedColor.value
      || (session.value?.data?.user as { color?: string | null } | undefined)?.color
      || legacyColor.value
    if (!raw) return DEFAULT_ACTIVITY_COLOR
    return resolveActivityColorPreset(raw) ?? (isHexColor(raw) ? { id: 'custom', color: raw.toLowerCase() } : DEFAULT_ACTIVITY_COLOR)
  })
  const selectedColorId = computed(() => currentColor.value.id)

  /** 프리셋 id 또는 HEX 로 내 개인 색 저장 → 내 모든 기록 · 기기의 색이 바뀜 */
  const setColor = async (idOrHex: string) => {
    const matched = resolveActivityColorPreset(idOrHex)
    if (!matched) return
    const previous = savedColor.value
    savedColor.value = matched.color
    try {
      await $fetch('/api/user/color', { method: 'PUT', body: { color: matched.color } })
      await authClient.getSession()
    } catch (err) {
      savedColor.value = previous
      throw err
    }
  }

  /** 세션에 개인 색이 없을 때 쓸 예전 기기 색 (설정 > 기기 목록에서 알려 줌) */
  const setLegacyColor = (hex?: string | null) => {
    legacyColor.value = isHexColor(hex) ? hex.toLowerCase() : null
  }

  return {
    selectedColorId,
    setLegacyColor,
    currentColor,
    setColor,
    presets: ACTIVITY_COLOR_PRESETS
  }
}

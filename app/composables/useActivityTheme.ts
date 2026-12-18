/** 사용자가 고르는 개인 활동 색 (화면에는 style 바인딩으로 HEX 를 그대로 사용) */
export interface ActivityColorOption {
  id: string
  color: string
}

const DEFAULT_ACTIVITY_COLOR: ActivityColorOption = {
  id: 'indigo',
  color: '#4f46e5'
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

export function useActivityTheme() {
  const selectedColorId = useState<string>('activity_color_id', () => 'indigo')

  // 클라이언트 로컬스토리지에서 이전 설정 복구
  if (import.meta.client) {
    try {
      const saved = localStorage.getItem('activity_color_id')
      if (saved && ACTIVITY_COLOR_PRESETS.some(p => p.id === saved)) {
        selectedColorId.value = saved
      }
    } catch { /* ignore */ }
  }

  const currentColor = computed<ActivityColorOption>(() => {
    return ACTIVITY_COLOR_PRESETS.find(p => p.id === selectedColorId.value) ?? DEFAULT_ACTIVITY_COLOR
  })

  const setColor = async (idOrHex: string, saveToDb = true) => {
    const matched = resolveActivityColorPreset(idOrHex)
    if (!matched) return
    selectedColorId.value = matched.id
    if (import.meta.client) {
      try {
        localStorage.setItem('activity_color_id', matched.id)
      } catch { /* ignore */ }
    }

    if (saveToDb) {
      try {
        await $fetch('/api/settings', {
          method: 'POST',
          body: {
            activity_color: matched.id,
            device_color: matched.color
          }
        })
      } catch { /* ignore */ }
    }
  }

  return {
    selectedColorId,
    currentColor,
    setColor,
    presets: ACTIVITY_COLOR_PRESETS
  }
}

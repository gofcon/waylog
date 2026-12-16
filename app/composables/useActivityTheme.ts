export interface ActivityColorOption {
  id: string
  name: string
  color: string
  badgeBg: string
  badgeBorder: string
}

const DEFAULT_ACTIVITY_COLOR: ActivityColorOption = {
  id: 'indigo',
  name: '인디고 (Indigo)',
  color: '#4f46e5',
  badgeBg: 'bg-indigo-600',
  badgeBorder: 'border-indigo-600'
}

export const ACTIVITY_COLOR_PRESETS: ActivityColorOption[] = [
  DEFAULT_ACTIVITY_COLOR,
  { id: 'orange', name: '오렌지 (Orange)', color: '#c2410c', badgeBg: 'bg-orange-700', badgeBorder: 'border-orange-700' },
  { id: 'emerald', name: '초록 (Emerald)', color: '#059669', badgeBg: 'bg-emerald-600', badgeBorder: 'border-emerald-600' },
  { id: 'sky', name: '스카이블루 (Sky Blue)', color: '#0284c7', badgeBg: 'bg-sky-600', badgeBorder: 'border-sky-600' },
  { id: 'violet', name: '바이올렛 (Violet)', color: '#7c3aed', badgeBg: 'bg-violet-600', badgeBorder: 'border-violet-600' },
  { id: 'rose', name: '로즈 (Rose)', color: '#e11d48', badgeBg: 'bg-rose-600', badgeBorder: 'border-rose-600' },
  { id: 'amber', name: '앰버 (Amber)', color: '#b45309', badgeBg: 'bg-amber-700', badgeBorder: 'border-amber-700' }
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

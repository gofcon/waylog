/**
 * 지도 · 목록에서 쓰는 내 개인 색 (nuxtbase useUserColor, 서버 user.color)
 * - 기록은 서버가 붙여 보내는 주인 색(device_color)을 쓰고, 이 값은 대체 색 · 설정 화면용
 */
export function useActivityTheme() {
  const { color } = useUserColor()
  const { user } = useAuth()
  // useUserColor 의 "저장 전 미리 보이는 색" 상태. 개인 색을 고른 적 없는 사용자에게 예전 기기 색을 보여 주는 데 씀
  // (서버도 같은 순서로 정함: user.color → 최근 기기 색 → 기본 색). 색을 고르면 layer 가 비움
  const pendingColor = useState<string | null>('nuxtbase-user-color', () => null)

  const currentColor = computed(() => ({ color: color.value }))

  /** 세션에 개인 색이 없을 때 쓸 예전 기기 색 (설정 > 기기 목록에서 알려 줌) */
  const setLegacyColor = (hex?: string | null) => {
    if (user.value?.color || !isHexColor(hex)) return
    pendingColor.value = hex.trim().toLowerCase()
  }

  return { currentColor, setLegacyColor }
}

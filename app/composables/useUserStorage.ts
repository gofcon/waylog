import type { UserStorageState } from '#shared/types/domain'

/** 개인 저장소 연결 방식: 없음 · gsync 연결(읽기 전용) · 직접 등록(고급 설정) */
export type UserStorageMode = 'none' | 'gsync' | 'manual'

/**
 * 내 개인 저장소 상태 (설정 · 사진 연동 · 사진 첨부 버튼이 함께 씀)
 * - 한 번 받은 값은 다시 받지 않고 같이 씀. 바뀌면 refresh() 또는 state 에 새 값을 넣음
 * - canUpload: 앱에서 사진을 올릴 수 있는지. gsync 연결은 읽기 전용 키라 올릴 수 없고 gsync 앱이 올림
 */
export const useUserStorage = () => {
  const { data: state, pending, refresh } = useLazyFetch<UserStorageState>('/api/user/storage', {
    key: 'waylog-user-storage',
    getCachedData: (key, nuxtApp) => nuxtApp.payload.data[key] ?? nuxtApp.static.data[key]
  })

  const mode = computed<UserStorageMode>(() => {
    if (!state.value?.configured) return 'none'
    return state.value.provider === 'gsync' && state.value.gsync ? 'gsync' : 'manual'
  })
  const canUpload = computed(() => Boolean(state.value?.configured && !state.value?.readOnly && state.value?.hasSecret))

  return { state, pending, refresh, mode, canUpload }
}

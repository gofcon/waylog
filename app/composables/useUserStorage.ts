import type { UserStorageState } from '#shared/types/domain'

/** 개인 저장소 등록 여부 */
export type UserStorageMode = 'none' | 'connected'

/**
 * 내 개인 저장소 상태 (설정 · 사진 연동 · 사진 첨부 버튼이 함께 씀)
 * - 한 번 받은 값은 다시 받지 않고 같이 씀. 바뀌면 refresh() 또는 state 에 새 값을 넣음
 * - canUpload: 저장소에 쓸 수 있는지 (사진 올리기 · 일기 md 저장). 읽기 전용 키면 안 됨
 */
export const useUserStorage = () => {
  const { data: state, pending, refresh } = useLazyFetch<UserStorageState>('/api/user/storage', {
    key: 'waylog-user-storage',
    getCachedData: (key, nuxtApp) => nuxtApp.payload.data[key] ?? nuxtApp.static.data[key]
  })

  const mode = computed<UserStorageMode>(() => state.value?.configured ? 'connected' : 'none')
  const canUpload = computed(() => Boolean(state.value?.configured && !state.value?.readOnly && state.value?.hasSecret))

  return { state, pending, refresh, mode, canUpload }
}

import type { UserStorageState } from '#shared/types/domain'

const STORAGE_STATE_KEY = 'waylog-user-storage'

/** 개인 저장소 등록 여부 */
export type UserStorageMode = 'none' | 'connected'

/**
 * 내 개인 저장소 상태 (설정 · 사진 연동 · 사진 첨부 버튼이 함께 씀)
 * - 한 번 받은 값은 다시 받지 않고 같이 씀. 바뀌면 refresh() 또는 state 에 새 값을 넣음
 * - canUpload: 저장소에 쓸 수 있는지 (사진 올리기 · 일기 md 저장). 읽기 전용 키면 안 됨
 */
export const useUserStorage = () => {
  const nuxtApp = useNuxtApp()
  const { data, pending, refresh } = useLazyFetch<UserStorageState>('/api/user/storage', {
    key: STORAGE_STATE_KEY,
    // 화면을 처음 열 때만 받아 둔 값을 씀. refresh() 에도 돌려주면 저장 전 값으로 되돌아감
    getCachedData: (key, app, { cause }) => cause === 'initial' ? app.payload.data[key] : undefined
  })

  /** 저장 · 해제 결과를 넣으면 다른 화면이 다시 쓰는 값도 함께 바뀜 */
  const state = computed<UserStorageState | null | undefined>({
    get: () => data.value,
    set: (value) => {
      nuxtApp.payload.data[STORAGE_STATE_KEY] = value ?? undefined
      data.value = value ?? undefined
    }
  })

  const mode = computed<UserStorageMode>(() => state.value?.configured ? 'connected' : 'none')
  const canUpload = computed(() => Boolean(state.value?.configured && !state.value?.readOnly && state.value?.hasSecret))

  return { state, pending, refresh, mode, canUpload }
}

/**
 * API 오류 코드 — 서버는 createError 의 data.code 로 보내고, 클라이언트는 `apiErrors.<CODE>` i18n 키로 번역한다.
 * 새 코드를 추가하면 i18n/locales/{ko,en}.json 의 apiErrors 에도 반드시 등록한다 (테스트로 검사).
 */
export const API_ERROR_CODES = [
  'UNAUTHORIZED',
  'INVALID_INPUT',
  'ORG_NOT_MEMBER',
  'RECORD_NOT_FOUND',
  'RECORD_NOT_OWNER',
  'PHOTO_NOT_FOUND',
  'PHOTO_NOT_OWNER',
  'WEB_HISTORY_NOT_SHAREABLE',
  'PLACE_SHARE_NOT_OWNER',
  'PLACE_NOT_FOUND',
  'PLACE_GROUP_NOT_FOUND',
  'PLACE_GROUP_NAME_TAKEN',
  'DEVICE_ORG_NOT_MEMBER',
  'DEVICE_NOT_MANAGER',
  'DEVICE_ID_TAKEN',
  'DEVICE_NOT_FOUND',
  'NODE_LINK_INVALID'
] as const

export type ApiErrorCode = typeof API_ERROR_CODES[number]

export interface ApiErrorData {
  code: ApiErrorCode
  params?: Record<string, string | number>
}

/** $fetch 오류 객체에서 API 오류 코드·파라미터 추출 */
export function getApiErrorData(err: unknown): ApiErrorData | null {
  if (!err || typeof err !== 'object') return null
  const e = err as { data?: { data?: unknown }, cause?: { data?: unknown } }
  const candidate = (e.data?.data ?? (e as { data?: unknown }).data) as Partial<ApiErrorData> | undefined
  if (candidate && typeof candidate.code === 'string' && (API_ERROR_CODES as readonly string[]).includes(candidate.code)) {
    return { code: candidate.code as ApiErrorCode, params: candidate.params }
  }
  return null
}

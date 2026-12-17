import type { ApiErrorCode } from '#shared/utils/apiErrors'

/**
 * 코드가 붙은 API 오류 생성
 * - statusMessage: 기존 클라이언트·로그용 기본 문구(한국어)
 * - data.code / data.params: 클라이언트가 `apiErrors.<code>` 로 번역 (app/utils/toErrorMessage.ts)
 */
export function apiError(
  statusCode: number,
  code: ApiErrorCode,
  message: string,
  params?: Record<string, string | number>
) {
  return createError({ statusCode, statusMessage: message, data: { code, ...(params ? { params } : {}) } })
}

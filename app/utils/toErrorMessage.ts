import { getApiErrorData } from '#shared/utils/apiErrors'

type Translator = (key: string, params?: Record<string, string | number>) => string

let translate: Translator | null = null

/** plugins/api-errors.ts 에서 i18n 번역 함수를 연결 */
export function setApiErrorTranslator(fn: Translator) {
  translate = fn
}

/**
 * 오류 객체에서 사용자에게 보여줄 문구를 꺼냄 (nuxtbase toErrorMessage 대체)
 * 1. 서버가 data.code 를 보냈으면 `apiErrors.<code>` 번역
 * 2. 그 외에는 nuxtbase 와 동일: data.statusMessage → data.message → statusMessage → message
 */
export function toErrorMessage(err: unknown, fallback?: string): string | undefined {
  const apiErr = getApiErrorData(err)
  if (apiErr && translate) {
    const text = translate(`apiErrors.${apiErr.code}`, apiErr.params)
    if (text && text !== `apiErrors.${apiErr.code}`) return text
  }
  if (typeof err === 'string') return err || fallback
  if (err && typeof err === 'object') {
    const e = err as { data?: { statusMessage?: unknown, message?: unknown }, statusMessage?: unknown, message?: unknown }
    for (const value of [e.data?.statusMessage, e.data?.message, e.statusMessage, e.message]) {
      if (typeof value === 'string' && value) return value
    }
  }
  return fallback
}

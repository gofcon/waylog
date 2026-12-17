/**
 * API 오류 코드(data.code)를 현재 로케일로 번역하도록 toErrorMessage 에 i18n 연결
 */
export default defineNuxtPlugin((nuxtApp) => {
  const i18n = nuxtApp.$i18n as { t: (key: string, params?: Record<string, unknown>) => string }
  setApiErrorTranslator((key, params) => i18n.t(key, params || {}))
})

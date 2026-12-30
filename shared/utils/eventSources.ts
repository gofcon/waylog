/** 기록 출처. 앱(GTrace)과 웹이 같은 값을 씀 (docs/common-schema.sql) */

/** 방문 · 이동: 휴대폰 GPS 로 만든 것 · 구글 타임라인에서 가져온 것 */
export const VISIT_SOURCES = ['gps_tracker', 'google'] as const

/** 앱이 모아 저장소로 보내는 메시지 */
export const APP_MESSAGE_SOURCES = ['sms', 'notification', 'memo', 'share'] as const

/** 메시지 화면이 다루고 방문 장소에 연결할 수 있는 출처 (웹에만 있는 whatsapp · telegram · card 포함) */
export const MESSAGE_SOURCES = [...APP_MESSAGE_SOURCES, 'whatsapp', 'telegram', 'card', 'manual'] as const

const includes = (list: readonly string[], value?: string | null) => Boolean(value) && list.includes(value!)

export const isVisitSource = (source?: string | null) => includes(VISIT_SOURCES, source)
export const isAppMessageSource = (source?: string | null) => includes(APP_MESSAGE_SOURCES, source)

/** 지출인지: 출처가 아니라 금액으로 판단 (없으면 0, 취소는 음수) */
export const hasAmount = (item: { amount?: number | null }) => Boolean(Number(item.amount))

/** 저장소 메시지의 출처. 앱이 정한 값이 아니면(예: 전달 앱 이름) 메모로 봄 */
export function resolveAppMessageSource(...candidates: (string | null | undefined)[]): typeof APP_MESSAGE_SOURCES[number] {
  return (candidates.find(isAppMessageSource) ?? 'memo') as typeof APP_MESSAGE_SOURCES[number]
}

/** SQL 의 IN (...) 목록 */
export const sourceListSql = (values: readonly string[]) => `(${values.map(v => `'${v}'`).join(', ')})`

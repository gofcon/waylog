import { z } from 'zod'

/** 날짜(YYYY-MM-DD) 또는 시각(ISO 8601) */
const dateOrDateTime = z.string().trim().max(40).refine(
  v => /^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isNaN(Date.parse(v)),
  'YYYY-MM-DD 또는 ISO 시각'
)

const timeZone = z.string().trim().max(60).refine((tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}, 'IANA 시간대 (예: Asia/Seoul)')

export const EXPORT_FORMATS = ['json', 'jsonl', 'geojson', 'csv'] as const
export type ExportFormat = typeof EXPORT_FORMATS[number]

/**
 * 위치 내보내기 조건 (GET /api/export/locations 의 query)
 * - 기간: from · to (날짜면 tz 기준 그날 전체) 또는 days (오늘 포함 최근 N일). 둘 다 없으면 오늘
 * - after: 받은 위치의 마지막 id. 그 뒤에 들어온 위치만 (이어받기). 기간과 함께 쓸 수 있음
 * - device: 기기 이름 · 기기 ID 를 쉼표로. maxAccuracy: 이 오차(m) 이하만
 */
export const exportLocationsQuerySchema = z.object({
  from: dateOrDateTime.optional(),
  to: dateOrDateTime.optional(),
  days: z.coerce.number().int().min(1).max(366).optional(),
  after: z.coerce.number().int().min(0).optional(),
  device: z.string().trim().max(500).optional(),
  maxAccuracy: z.coerce.number().positive().max(100000).optional(),
  format: z.enum(EXPORT_FORMATS).default('json'),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
  tz: timeZone.default('Asia/Seoul')
})
export type ExportLocationsQuery = z.output<typeof exportLocationsQuerySchema>

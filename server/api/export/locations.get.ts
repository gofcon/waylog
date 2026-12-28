import { exportLocationsQuerySchema } from '#shared/schemas/export'
import { formatExportPoints, resolveExportRange } from '#shared/utils/exportData'
import { apiError } from '../../utils/apiError'
import { getDb } from '../../utils/db'
import { resolveExportUser } from '../../utils/exportKey'
import { queryUserLocations } from '../../utils/exportLocations'
import { getQueryWith } from '../../utils/validation'

/**
 * 내 OwnTracks 위치 내보내기 (다른 앱이 받아 가는 API, 조건은 query)
 * - 인증: Authorization: Bearer <내보내기 API 키> (설정 > 데이터 내보내기 API), 또는 로그인 세션
 * - 조건: from · to | days, after(이어받기), device, maxAccuracy, format(json · jsonl · geojson · csv), limit, tz
 * - 한 번에 limit 줄까지 살펴봄. hasMore 면 next 를 after 로 넘겨 이어서 받음 (응답 헤더 X-Next-Cursor · X-Has-More 도 같음)
 * - 내 기기 토큰으로 들어온 위치만 (공용 토큰은 쓰지 않음)
 */
export default defineEventHandler(async (event) => {
  const db = await getDb()
  const userId = await resolveExportUser(event, db)
  const query = getQueryWith(event, exportLocationsQuerySchema)

  let range
  try {
    range = resolveExportRange(query)
  } catch {
    throw apiError(400, 'INVALID_INPUT', '기간이 올바르지 않습니다. from 은 to 보다 앞이어야 합니다.', { field: 'from', message: 'from < to' })
  }

  const { points, hasMore, next } = await queryUserLocations(db, userId, {
    range,
    after: query.after,
    device: query.device,
    maxAccuracy: query.maxAccuracy,
    limit: query.limit
  })
  const { body, contentType, extension } = formatExportPoints(query.format, points, { next, hasMore, range })

  setHeader(event, 'Content-Type', contentType)
  setHeader(event, 'Content-Disposition', `inline; filename="locations_${range.label}.${extension}"`)
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(event, 'X-Has-More', hasMore ? '1' : '0')
  if (next !== null) setHeader(event, 'X-Next-Cursor', String(next))
  setHeader(event, 'X-Point-Count', String(points.length))
  return body
})

import { EXPORT_FORMATS } from '#shared/schemas/export'
import { getDb } from '../../utils/db'
import { resolveExportUser } from '../../utils/exportKey'

/**
 * 내보내기 API 안내 (키 확인용으로도 씀: 키가 맞으면 200)
 * - 받는 앱(gsync 등)은 여기서 데이터 종류와 조건을 읽음
 */
export default defineEventHandler(async (event) => {
  await resolveExportUser(event, await getDb())
  return {
    app: 'glog',
    version: 1,
    auth: 'Authorization: Bearer <API key>',
    datasets: [
      {
        id: 'locations',
        description: 'OwnTracks GPS points',
        path: '/api/export/locations',
        formats: EXPORT_FORMATS,
        params: {
          from: 'YYYY-MM-DD or ISO time (inclusive)',
          to: 'YYYY-MM-DD (whole day) or ISO time (exclusive)',
          days: 'last N days including today (1-366). Default today when no range and no after',
          after: 'last received id: only points added after it (resume)',
          device: 'device names or ids, comma separated',
          maxAccuracy: 'meters: only points at or under this accuracy',
          format: EXPORT_FORMATS.join(' | '),
          limit: 'rows to scan per call (1-5000, default 1000)',
          tz: 'IANA time zone for dates (default Asia/Seoul)'
        },
        paging: 'when hasMore (header X-Has-More: 1), call again with after = next (header X-Next-Cursor)'
      }
    ]
  }
})

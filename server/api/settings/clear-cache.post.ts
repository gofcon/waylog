import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'

export default defineEventHandler(async () => {
  const db = await getDb()
  clearMemoryCache()

  try {
    const res = await db.run('DELETE FROM location_cache')
    return {
      success: true,
      clearedCount: res.changes,
      message: `${res.changes}개의 저장된 위치 데이터가 삭제되었습니다.`
    }
  } catch (err: unknown) {
    throw createError({ statusCode: 500, statusMessage: `저장된 위치 삭제 실패: ${getErrorMessage(err)}` })
  }
})

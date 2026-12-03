import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';

export default defineEventHandler(() => {
  const db = getDb();
  clearMemoryCache();

  try {
    const res = db.prepare('DELETE FROM location_cache').run();
    return {
      success: true,
      clearedCount: res.changes,
      message: `${res.changes}개의 위치 캐시 데이터가 삭제되었습니다.`
    };
  } catch (err: any) {
    throw createError({ statusCode: 500, statusMessage: `캐시 삭제 실패: ${err.message}` });
  }
});

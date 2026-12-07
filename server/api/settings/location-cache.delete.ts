import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  let coordKeys: string[] = [];

  if (Array.isArray(body.coord_keys)) {
    coordKeys = body.coord_keys.filter((k: any) => typeof k === 'string' && k.trim() !== '');
  } else if (typeof body.coord_key === 'string' && body.coord_key.trim()) {
    coordKeys = [body.coord_key.trim()];
  }

  if (coordKeys.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '삭제할 coord_key 목록이 필요합니다.'
    });
  }

  const db = await getDb();
  try {
    const placeholders = coordKeys.map(() => '?').join(',');
    const res = await db.run(`DELETE FROM location_cache WHERE coord_key IN (${placeholders})`, coordKeys);
    clearMemoryCache();

    return {
      success: true,
      deletedCount: res.changes,
      message: `${res.changes}개의 저장된 위치 항목이 삭제되었습니다.`
    };
  } catch (err: any) {
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 삭제 실패: ${err.message}`
    });
  }
});

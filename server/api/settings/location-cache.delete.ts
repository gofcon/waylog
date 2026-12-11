import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {};
  let ids: number[] = [];
  let coordKeys: string[] = [];

  if (Array.isArray(body.ids)) {
    ids = body.ids.map((v: any) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0);
  } else if (body.id !== undefined && body.id !== null && body.id !== '') {
    const n = Number(body.id);
    if (Number.isInteger(n) && n > 0) ids = [n];
  }

  if (ids.length === 0) {
    if (Array.isArray(body.coord_keys)) {
      coordKeys = body.coord_keys.filter((k: any) => typeof k === 'string' && k.trim() !== '');
    } else if (typeof body.coord_key === 'string' && body.coord_key.trim()) {
      coordKeys = [body.coord_key.trim()];
    }
  }

  if (ids.length === 0 && coordKeys.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '삭제할 id(또는 coord_key) 목록이 필요합니다.'
    });
  }

  const db = await getDb();
  try {
    let deletedCount = 0;
    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(',');
      const res = await db.run(`DELETE FROM location_cache WHERE id IN (${placeholders})`, ids);
      deletedCount = res.changes;
    } else {
      const placeholders = coordKeys.map(() => '?').join(',');
      const res = await db.run(`DELETE FROM location_cache WHERE coord_key IN (${placeholders})`, coordKeys);
      deletedCount = res.changes;
    }

    clearMemoryCache();

    return {
      success: true,
      deletedCount,
      message: `${deletedCount}개의 저장된 위치 항목이 삭제되었습니다.`
    };
  } catch (err: any) {
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 삭제 실패: ${err.message}`
    });
  }
});

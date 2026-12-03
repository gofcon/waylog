import { getDb } from '../../utils/db';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const coordKey = body.coord_key as string;
  const newTitle = (body.title || '').trim();

  if (!coordKey || !newTitle) {
    throw createError({
      statusCode: 400,
      statusMessage: 'coord_key와 title(표시명)이 필요합니다.'
    });
  }

  const db = getDb();
  try {
    const res = db.prepare(`
      UPDATE location_cache
      SET title = ?, updated_at = CURRENT_TIMESTAMP
      WHERE coord_key = ?
    `).run(newTitle, coordKey);

    if (res.changes === 0) {
      throw createError({
        statusCode: 404,
        statusMessage: '해당 위치 캐시 항목을 찾을 수 없습니다.'
      });
    }

    return {
      success: true,
      message: '표시명이 저장되었습니다.',
      coord_key: coordKey,
      title: newTitle
    };
  } catch (err: any) {
    throw createError({
      statusCode: 500,
      statusMessage: `위치 캐시 수정 실패: ${err.message}`
    });
  }
});

import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  normalizeLocationRadius
} from '../../utils/locationMatcher';

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const coordKey = typeof body.coord_key === 'string' ? body.coord_key.trim() : '';
  const newTitle = typeof body.title === 'string' ? body.title.trim() : '';
  const hasRadius = body.radius !== undefined && body.radius !== null && body.radius !== '';
  const normalizedRadius = hasRadius
    ? normalizeLocationRadius(body.radius, DEFAULT_LOCATION_RADIUS_METERS)
    : null;

  if (!coordKey || !newTitle) {
    throw createError({
      statusCode: 400,
      statusMessage: 'coord_key와 title(표시명)이 필요합니다.'
    });
  }

  const db = await getDb();
  try {
    const res = await db.run(
      `
      UPDATE location_cache
      SET title = ?,
          radius = COALESCE(?, radius, ?),
          source = 'custom',
          updated_at = CURRENT_TIMESTAMP
      WHERE coord_key = ?
    `,
      [newTitle, normalizedRadius, DEFAULT_LOCATION_RADIUS_METERS, coordKey]
    );

    if (res.changes === 0) {
      throw createError({
        statusCode: 404,
        statusMessage: '해당 저장된 위치 항목을 찾을 수 없습니다.'
      });
    }

    clearMemoryCache();

    const updated = await db.get<{ radius: number; source: string }>(
      `
      SELECT COALESCE(radius, ?) as radius, source
      FROM location_cache
      WHERE coord_key = ?
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, coordKey]
    );

    return {
      success: true,
      message: '저장된 위치가 커스텀으로 저장되었습니다.',
      coord_key: coordKey,
      title: newTitle,
      radius: updated?.radius ?? normalizedRadius ?? DEFAULT_LOCATION_RADIUS_METERS,
      source: updated?.source ?? 'custom'
    };
  } catch (err: any) {
    if (err?.statusCode) throw err;
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 수정 실패: ${err.message}`
    });
  }
});

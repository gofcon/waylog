import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  formatCoordKey,
  normalizeLocationRadius
} from '../../utils/locationMatcher';

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {};
  const rawId = body.id !== undefined && body.id !== null && body.id !== '' ? Number(body.id) : null;
  const hasValidId = rawId !== null && Number.isInteger(rawId) && rawId > 0;
  const coordKey = typeof body.coord_key === 'string' ? body.coord_key.trim() : '';
  const newTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
  const hasRadius = body.radius !== undefined && body.radius !== null && body.radius !== '';
  const normalizedRadius = hasRadius
    ? normalizeLocationRadius(body.radius, DEFAULT_LOCATION_RADIUS_METERS)
    : null;
  const hasAddress = typeof body.address === 'string';
  const newAddress = hasAddress ? body.address.trim().slice(0, 500) : null;

  const hasLat = body.lat !== undefined && body.lat !== null && body.lat !== '';
  const hasLng = body.lng !== undefined && body.lng !== null && body.lng !== '';
  let nextLat: number | null = null;
  let nextLng: number | null = null;
  if (hasLat || hasLng) {
    const parsedLat = Number(body.lat);
    const parsedLng = Number(body.lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng) || Math.abs(parsedLat) > 90 || Math.abs(parsedLng) > 180) {
      throw createError({
        statusCode: 400,
        statusMessage: '유효한 위도(-90~90)와 경도(-180~180)를 입력해주세요.'
      });
    }
    nextLat = parsedLat;
    nextLng = parsedLng;
  }

  if ((!hasValidId && !coordKey) || !newTitle) {
    throw createError({
      statusCode: 400,
      statusMessage: 'id(또는 coord_key)와 title(표시명)이 필요합니다.'
    });
  }

  const db = await getDb();
  try {
    const targetRow = hasValidId
      ? await db.get<any>('SELECT id, coord_key, lat, lng, address FROM location_cache WHERE id = ?', [rawId])
      : await db.get<any>('SELECT id, coord_key, lat, lng, address FROM location_cache WHERE coord_key = ? ORDER BY id ASC LIMIT 1', [coordKey]);

    if (!targetRow) {
      throw createError({
        statusCode: 404,
        statusMessage: '해당 저장된 위치 항목을 찾을 수 없습니다.'
      });
    }

    const finalLat = nextLat ?? Number(targetRow.lat);
    const finalLng = nextLng ?? Number(targetRow.lng);
    const finalCoordKey = nextLat !== null && nextLng !== null
      ? formatCoordKey(finalLat, finalLng, 5)
      : targetRow.coord_key;
    const finalAddress = newAddress !== null ? newAddress : (targetRow.address || '');

    await db.run(
      `
      UPDATE location_cache
      SET coord_key = ?,
          lat = ?,
          lng = ?,
          title = ?,
          address = ?,
          radius = COALESCE(?, radius, ?),
          source = 'custom',
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
      [finalCoordKey, finalLat, finalLng, newTitle, finalAddress, normalizedRadius, DEFAULT_LOCATION_RADIUS_METERS, targetRow.id]
    );

    clearMemoryCache();

    const updated = await db.get<any>(
      `
      SELECT id, coord_key, lat, lng, title, address, COALESCE(radius, ?) as radius, source
      FROM location_cache
      WHERE id = ?
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, targetRow.id]
    );

    return {
      success: true,
      message: '저장된 위치가 커스텀으로 저장되었습니다.',
      id: updated?.id ?? targetRow.id,
      coord_key: updated?.coord_key ?? finalCoordKey,
      lat: updated?.lat ?? finalLat,
      lng: updated?.lng ?? finalLng,
      title: updated?.title ?? newTitle,
      address: updated?.address ?? finalAddress,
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

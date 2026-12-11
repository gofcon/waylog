import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import {
  calculateDistanceMeters,
  DEFAULT_LOCATION_RADIUS_METERS,
  formatCoordKey,
  normalizeLocationRadius
} from '../../utils/locationMatcher';
import { resolveLocationActor } from '../../utils/security';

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

  const requestedScope = body.scope === 'system' ? 'system' : body.scope === 'personal' ? 'personal' : null;
  const actor = await resolveLocationActor(event);

  const db = await getDb();
  try {
    const targetRow = hasValidId
      ? await db.get<any>('SELECT id, coord_key, lat, lng, title, address, radius, source, user_id FROM location_cache WHERE id = ?', [rawId])
      : await db.get<any>('SELECT id, coord_key, lat, lng, title, address, radius, source, user_id FROM location_cache WHERE coord_key = ? ORDER BY id ASC LIMIT 1', [coordKey]);

    if (!targetRow) {
      throw createError({
        statusCode: 404,
        statusMessage: '해당 저장된 위치 항목을 찾을 수 없습니다.'
      });
    }

    // 다른 사용자의 개인 커스텀 위치 수정 차단
    if (targetRow.user_id && targetRow.user_id !== actor.userId) {
      throw createError({
        statusCode: 403,
        statusMessage: '다른 사용자의 개인 커스텀 위치는 수정할 수 없습니다.'
      });
    }

    const finalLat = nextLat ?? Number(targetRow.lat);
    const finalLng = nextLng ?? Number(targetRow.lng);
    const finalCoordKey = nextLat !== null && nextLng !== null
      ? formatCoordKey(finalLat, finalLng, 5)
      : targetRow.coord_key;
    const finalAddress = newAddress !== null ? newAddress : (targetRow.address || '');
    const finalRadius = normalizedRadius ?? Number(targetRow.radius || DEFAULT_LOCATION_RADIUS_METERS);

    const isTargetSystem = !targetRow.user_id;

    if (isTargetSystem && requestedScope === 'system' && !actor.isAdmin) {
      throw createError({
        statusCode: 403,
        statusMessage: '시스템 공용 위치는 관리자만 직접 수정할 수 있습니다.'
      });
    }

    // 로그인 사용자가 시스템 공용 행을 개인 범위로 수정하는 경우:
    // 시스템 원본을 보존하고 본인만의 개인 커스텀 오버라이드 행을 생성(또는 기존 개인 오버라이드 갱신)
    const shouldCreatePersonalOverride =
      isTargetSystem && Boolean(actor.userId) && !(requestedScope === 'system' && actor.isAdmin);

    if (shouldCreatePersonalOverride && actor.userId) {
      const existingPersonalCandidates = await db.all<any>(
        `
        SELECT id, coord_key, lat, lng, title, address, COALESCE(radius, ?) as radius
        FROM location_cache
        WHERE user_id = ?
          AND lat BETWEEN ? AND ?
          AND lng BETWEEN ? AND ?
      `,
        [DEFAULT_LOCATION_RADIUS_METERS, actor.userId, finalLat - 0.0005, finalLat + 0.0005, finalLng - 0.0005, finalLng + 0.0005]
      );

      const sameSpotPersonal = existingPersonalCandidates.find(
        (c: any) =>
          c.coord_key === finalCoordKey ||
          calculateDistanceMeters(Number(c.lat), Number(c.lng), finalLat, finalLng) <= 5
      );

      let resultId: number;
      if (sameSpotPersonal) {
        await db.run(
          `
          UPDATE location_cache
          SET coord_key = ?,
              lat = ?,
              lng = ?,
              title = ?,
              address = ?,
              radius = ?,
              source = 'custom',
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND user_id = ?
        `,
          [finalCoordKey, finalLat, finalLng, newTitle, finalAddress, finalRadius, sameSpotPersonal.id, actor.userId]
        );
        resultId = Number(sameSpotPersonal.id);
      } else {
        const ins = await db.run(
          `
          INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, user_id, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'custom', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `,
          [finalCoordKey, finalLat, finalLng, newTitle, finalAddress, finalRadius, actor.userId]
        );
        resultId = Number(ins.lastInsertRowid || 0);
      }

      clearMemoryCache();

      const saved = await db.get<any>(
        `
        SELECT id, coord_key, lat, lng, title, address, COALESCE(radius, ?) as radius, source, user_id
        FROM location_cache
        WHERE id = ?
      `,
        [DEFAULT_LOCATION_RADIUS_METERS, resultId]
      );

      return {
        success: true,
        overridden: true,
        message: '내 개인 커스텀 위치로 우선 저장되었습니다. (시스템 원본 유지)',
        id: saved?.id ?? resultId,
        coord_key: saved?.coord_key ?? finalCoordKey,
        lat: saved?.lat ?? finalLat,
        lng: saved?.lng ?? finalLng,
        title: saved?.title ?? newTitle,
        address: saved?.address ?? finalAddress,
        radius: saved?.radius ?? finalRadius,
        source: saved?.source ?? 'custom',
        user_id: saved?.user_id ?? actor.userId,
        scope: 'personal' as const
      };
    }

    // 본인 개인 커스텀 행 직접 수정 또는 관리자의 시스템 공용 행 직접 수정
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
      SELECT id, coord_key, lat, lng, title, address, COALESCE(radius, ?) as radius, source, user_id
      FROM location_cache
      WHERE id = ?
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, targetRow.id]
    );

    const updatedScope = updated?.user_id ? 'personal' : 'system';
    return {
      success: true,
      overridden: false,
      message: updatedScope === 'personal'
        ? '내 개인 커스텀 위치가 수정되었습니다.'
        : '시스템 공용 위치가 커스텀으로 저장되었습니다.',
      id: updated?.id ?? targetRow.id,
      coord_key: updated?.coord_key ?? finalCoordKey,
      lat: updated?.lat ?? finalLat,
      lng: updated?.lng ?? finalLng,
      title: updated?.title ?? newTitle,
      address: updated?.address ?? finalAddress,
      radius: updated?.radius ?? finalRadius,
      source: updated?.source ?? 'custom',
      user_id: updated?.user_id ?? null,
      scope: updatedScope
    };
  } catch (err: any) {
    if (err?.statusCode) throw err;
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 수정 실패: ${err.message}`
    });
  }
});

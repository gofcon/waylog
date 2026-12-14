import type { SavedLocationCandidate } from '../../utils/locationMatcher'
import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import {
  calculateDistanceMeters,
  DEFAULT_LOCATION_RADIUS_METERS,
  formatCoordKey,
  isSystemLocationCandidate,
  normalizeLocationRadius
} from '../../utils/locationMatcher'
import { resolveLocationActor } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const rawId = body.id !== undefined && body.id !== null && body.id !== '' ? Number(body.id) : null
  const hasValidId = rawId !== null && Number.isInteger(rawId) && rawId > 0
  const coordKey = typeof body.coord_key === 'string' ? body.coord_key.trim() : ''
  const newTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : ''
  const hasRadius = body.radius !== undefined && body.radius !== null && body.radius !== ''
  const normalizedRadius = hasRadius
    ? normalizeLocationRadius(body.radius, DEFAULT_LOCATION_RADIUS_METERS)
    : null
  const hasAddress = typeof body.address === 'string'
  const newAddress = hasAddress ? body.address.trim().slice(0, 500) : null

  const hasLat = body.lat !== undefined && body.lat !== null && body.lat !== ''
  const hasLng = body.lng !== undefined && body.lng !== null && body.lng !== ''
  let nextLat: number | null = null
  let nextLng: number | null = null
  if (hasLat || hasLng) {
    const parsedLat = Number(body.lat)
    const parsedLng = Number(body.lng)
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng) || Math.abs(parsedLat) > 90 || Math.abs(parsedLng) > 180) {
      throw createError({
        statusCode: 400,
        statusMessage: '유효한 위도(-90~90)와 경도(-180~180)를 입력해주세요.'
      })
    }
    nextLat = parsedLat
    nextLng = parsedLng
  }

  if ((!hasValidId && !coordKey) || !newTitle) {
    throw createError({
      statusCode: 400,
      statusMessage: 'id(또는 coord_key)와 title(표시명)이 필요합니다.'
    })
  }

  const actor = await resolveLocationActor(event)
  const db = await getDb()

  try {
    const targetRow = hasValidId
      ? await db.get<SavedLocationCandidate>(
          `
          SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.radius, lc.source, lc.user_id,
                 UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn
          FROM location_cache lc
          LEFT JOIN user u ON lc.user_id = u.id
          WHERE lc.id = ?
        `,
          [rawId]
        )
      : await db.get<SavedLocationCandidate>(
          `
          SELECT lc.id, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.radius, lc.source, lc.user_id,
                 UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn
          FROM location_cache lc
          LEFT JOIN user u ON lc.user_id = u.id
          WHERE lc.coord_key = ?
          ORDER BY lc.id ASC LIMIT 1
        `,
          [coordKey]
        )

    if (!targetRow) {
      throw createError({
        statusCode: 404,
        statusMessage: '해당 저장된 위치 항목을 찾을 수 없습니다.'
      })
    }

    const isTargetSystem = isSystemLocationCandidate(targetRow)

    // 타인(다른 일반 사용자)의 개인 커스텀 위치 수정 차단
    if (!isTargetSystem && targetRow.user_id !== actor.userId) {
      throw createError({
        statusCode: 403,
        statusMessage: '다른 사용자의 개인 커스텀 위치는 수정할 수 없습니다.'
      })
    }

    const finalLat = nextLat ?? Number(targetRow.lat)
    const finalLng = nextLng ?? Number(targetRow.lng)
    const finalCoordKey = nextLat !== null && nextLng !== null
      ? formatCoordKey(finalLat, finalLng, 5)
      : targetRow.coord_key
    const finalAddress = newAddress !== null ? newAddress : (targetRow.address || '')
    const finalRadius = normalizedRadius ?? Number(targetRow.radius || DEFAULT_LOCATION_RADIUS_METERS)

    // 일반 사용자(admin_yn = 'N')가 시스템 공용(관리자 소유) 행을 수정할 때:
    // 관리자 원본 행을 그대로 보존하고 본인 user_id로 개인 커스텀 오버라이드 행을 생성/갱신
    if (isTargetSystem && !actor.isAdmin) {
      const existingPersonalCandidates = await db.all<{
        id: number
        coord_key: string
        lat: number
        lng: number
        title: string
        address: string
        radius: number
      }>(
        `
        SELECT id, coord_key, lat, lng, title, address, COALESCE(radius, ?) as radius
        FROM location_cache
        WHERE user_id = ?
          AND lat BETWEEN ? AND ?
          AND lng BETWEEN ? AND ?
      `,
        [DEFAULT_LOCATION_RADIUS_METERS, actor.userId, finalLat - 0.0005, finalLat + 0.0005, finalLng - 0.0005, finalLng + 0.0005]
      )

      const sameSpotPersonal = existingPersonalCandidates.find(
        c =>
          c.coord_key === finalCoordKey
          || calculateDistanceMeters(Number(c.lat), Number(c.lng), finalLat, finalLng) <= 5
      )

      let resultId: number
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
        )
        resultId = Number(sameSpotPersonal.id)
      } else {
        const ins = await db.run(
          `
          INSERT INTO location_cache (coord_key, lat, lng, title, address, source, radius, user_id, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'custom', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `,
          [finalCoordKey, finalLat, finalLng, newTitle, finalAddress, finalRadius, actor.userId]
        )
        resultId = Number(ins.lastInsertRowid || 0)
      }

      clearMemoryCache()

      const saved = await db.get<SavedLocationCandidate>(
        `
        SELECT id, coord_key, lat, lng, title, address, COALESCE(radius, ?) as radius, source, user_id
        FROM location_cache
        WHERE id = ?
      `,
        [DEFAULT_LOCATION_RADIUS_METERS, resultId]
      )

      return {
        success: true,
        overridden: true,
        message: '내 개인 커스텀 위치로 최우선 저장되었습니다. (시스템 원본 유지)',
        id: saved?.id ?? resultId,
        coord_key: saved?.coord_key ?? finalCoordKey,
        lat: saved?.lat ?? finalLat,
        lng: saved?.lng ?? finalLng,
        title: saved?.title ?? newTitle,
        address: saved?.address ?? finalAddress,
        radius: saved?.radius ?? finalRadius,
        source: saved?.source ?? 'custom',
        user_id: saved?.user_id ?? actor.userId,
        owner_admin_yn: 'N' as const,
        scope: 'personal' as const
      }
    }

    // 관리자(admin_yn = 'Y')의 시스템 공용 행 직접 수정 또는 일반 사용자의 본인 개인 행 직접 수정
    // (기존 user_id가 'system' 등 폴백 값이었다면 실제 관리자 ID로 정규화)
    const nextOwnerId = actor.isAdmin ? actor.userId : targetRow.user_id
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
          user_id = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
      [finalCoordKey, finalLat, finalLng, newTitle, finalAddress, normalizedRadius, DEFAULT_LOCATION_RADIUS_METERS, nextOwnerId, targetRow.id]
    )

    clearMemoryCache()

    const updated = await db.get<SavedLocationCandidate>(
      `
      SELECT id, coord_key, lat, lng, title, address, COALESCE(radius, ?) as radius, source, user_id
      FROM location_cache
      WHERE id = ?
    `,
      [DEFAULT_LOCATION_RADIUS_METERS, targetRow.id]
    )

    const updatedScope = actor.isAdmin ? 'system' : 'personal'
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
      user_id: updated?.user_id ?? nextOwnerId,
      owner_admin_yn: actor.adminYn,
      scope: updatedScope
    }
  } catch (err: unknown) {
    if ((err as { statusCode?: number })?.statusCode) throw err
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 수정 실패: ${getErrorMessage(err)}`
    })
  }
})

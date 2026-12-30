import { getDb } from '../../utils/db'
import { apiError } from '../../utils/apiError'
import { clearMemoryCache } from '../../utils/geocoding'
import {
  calculateDistanceMeters,
  DEFAULT_LOCATION_RADIUS_METERS,
  formatCoordKey,
  isSystemLocationCandidate,
  normalizeLocationRadius
} from '../../utils/locationMatcher'
import {
  boxAround,
  findPlaceById,
  insertPlaceStatement,
  PLACE_SELECT_SQL,
  renameVisitsStatement,
  resolvePlaceOwnerId,
  type PlaceRow
} from '../../utils/placeStore'
import { writePlaceFileInBackground } from '../../utils/placeFileSync'
import { resolveLocationActor } from '../../utils/security'

/**
 * 장소 고치기
 * - 내 장소, 관리자가 고치는 시스템 장소: 그 행을 고침
 * - 일반 계정이 고치는 시스템 장소, 다른 사람이 조직에 공유한 장소: 원본은 두고 내 장소를 만듦 (base_uid = 원본)
 * - 이 장소를 쓰는 방문의 이름도 함께 바꿈
 */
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
    const target = hasValidId
      ? await findPlaceById(db, rawId!)
      : await db.get<PlaceRow>(`${PLACE_SELECT_SQL} WHERE lc.coord_key = ? AND lc.deleted_at IS NULL ORDER BY lc.id ASC LIMIT 1`, [coordKey])
    if (!target) {
      throw createError({
        statusCode: 404,
        statusMessage: '해당 저장된 위치 항목을 찾을 수 없습니다.'
      })
    }

    const isSystem = isSystemLocationCandidate(target)
    const isMine = target.user_id === actor.userId
    const isOrgShared = Boolean(actor.activeOrgId && target.organization_id === actor.activeOrgId)
    if (!isSystem && !isMine && !isOrgShared) {
      throw createError({
        statusCode: 403,
        statusMessage: '다른 사용자의 개인 커스텀 위치는 수정할 수 없습니다.'
      })
    }

    const lat = nextLat ?? Number(target.lat)
    const lng = nextLng ?? Number(target.lng)
    const values = {
      coordKey: nextLat !== null ? formatCoordKey(lat, lng, 5) : target.coord_key,
      lat,
      lng,
      title: newTitle,
      address: newAddress ?? (target.address || ''),
      radius: normalizedRadius ?? Number(target.radius || DEFAULT_LOCATION_RADIUS_METERS)
    }
    const now = Date.now()

    const updatePlace = (place: PlaceRow, ownerId: string) => {
      const changed = place.title !== values.title || (place.address || '') !== values.address
        || Number(place.lat) !== lat || Number(place.lng) !== lng || Number(place.radius) !== values.radius
      return {
        sql: `UPDATE location_cache
              SET uid = COALESCE(uid, ?), user_id = ?, coord_key = ?, lat = ?, lng = ?, title = ?, address = ?, radius = ?,
                  source = 'custom', updated_at = ?, edited_at = ?
              WHERE id = ?`,
        args: [
          crypto.randomUUID(), ownerId, values.coordKey, lat, lng, values.title, values.address, values.radius,
          now, changed || !place.uid ? Math.max(now, (place.edited_at ?? 0) + 1) : place.edited_at, place.id
        ]
      }
    }

    let savedId: number
    const canEditDirectly = isMine || (isSystem && actor.isAdmin)
    if (canEditDirectly) {
      // 자동으로 찾은 주소를 관리자가 고치면 그때부터 관리자의 장소가 됨
      const ownerId = target.uid ? target.user_id : await resolvePlaceOwnerId(db, actor)
      await db.batch([
        updatePlace(target, ownerId),
        ...(target.uid && target.title !== newTitle
          ? [renameVisitsStatement({ fromUid: target.uid, toUid: target.uid, title: newTitle, userId: isSystem ? undefined : actor.userId })]
          : [])
      ])
      savedId = target.id
    } else {
      // 이미 고쳐 둔 내 장소가 있으면 그것을 고침. 자동으로 찾은 주소는 번호가 없어 같은 자리로 찾음
      const box = boxAround(lat, lng, 0.0005)
      const mine = target.uid
        ? await db.get<PlaceRow>(`${PLACE_SELECT_SQL} WHERE lc.user_id = ? AND lc.base_uid = ? AND lc.deleted_at IS NULL`, [actor.userId, target.uid])
        : (await db.all<PlaceRow>(
            `${PLACE_SELECT_SQL}
             WHERE lc.user_id = ? AND lc.source = 'custom' AND lc.base_uid IS NULL AND lc.deleted_at IS NULL
               AND lc.lat BETWEEN ? AND ? AND lc.lng BETWEEN ? AND ?`,
            [actor.userId, box.minLat, box.maxLat, box.minLng, box.maxLng]
          )).find(p => calculateDistanceMeters(Number(p.lat), Number(p.lng), lat, lng) <= 5)

      if (mine) {
        await db.batch([
          updatePlace(mine, actor.userId),
          ...(mine.uid ? [renameVisitsStatement({ fromUid: mine.uid, toUid: mine.uid, title: newTitle, userId: actor.userId })] : [])
        ])
        savedId = mine.id
      } else {
        const uid = crypto.randomUUID()
        await db.batch([
          insertPlaceStatement({ ...values, uid, userId: actor.userId, source: 'custom', baseUid: target.uid }, now),
          // 주요 장소(OwnTracks)로 켜고 끈 것을 이어받음
          {
            sql: `INSERT OR IGNORE INTO user_owntracks_places (user_id, location_id, enabled, created_at)
                  SELECT p.user_id, (SELECT id FROM location_cache WHERE user_id = ? AND uid = ?), p.enabled, CURRENT_TIMESTAMP
                  FROM user_owntracks_places p WHERE p.user_id = ? AND p.location_id = ?`,
            args: [actor.userId, uid, actor.userId, target.id]
          },
          ...(target.uid ? [renameVisitsStatement({ fromUid: target.uid, toUid: uid, title: newTitle, userId: actor.userId })] : [])
        ])
        const row = await db.get<{ id: number }>('SELECT id FROM location_cache WHERE user_id = ? AND uid = ?', [actor.userId, uid])
        savedId = Number(row?.id ?? 0)
      }
    }

    clearMemoryCache()
    await writePlaceFileInBackground(db, actor)

    const saved = await findPlaceById(db, savedId)
    if (!saved) throw apiError(404, 'PLACE_NOT_FOUND', '고친 장소를 다시 읽지 못했습니다.')
    const scope = isSystemLocationCandidate(saved) ? 'system' as const : 'personal' as const
    return {
      ...saved,
      success: true,
      overridden: !canEditDirectly,
      message: !canEditDirectly
        ? '내 장소로 저장되었습니다. 원본은 그대로이고 나에게만 이 이름으로 보입니다.'
        : scope === 'personal'
          ? '내 장소가 수정되었습니다.'
          : '시스템 공용 위치가 커스텀으로 저장되었습니다.',
      scope
    }
  } catch (err: unknown) {
    if ((err as { statusCode?: number })?.statusCode) throw err
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 수정 실패: ${getErrorMessage(err)}`
    })
  }
})

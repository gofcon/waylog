import { getDb } from '../../utils/db'
import { isSystemLocationCandidate } from '../../utils/locationMatcher'
import { resolveLocationActor } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const rawId = Number(body.id)
  const enabled = Boolean(body.enabled)

  if (!Number.isInteger(rawId) || rawId <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 장소 ID가 필요합니다.'
    })
  }

  const actor = await resolveLocationActor(event)
  const db = await getDb()

  const targetRow = await db.get<{
    id: number
    source: string
    user_id?: string | null
    organization_id?: string | null
    owner_admin_yn?: string | null
  }>(
    `
    SELECT lc.id, lc.source, lc.user_id, lc.organization_id, UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn
    FROM location_cache lc
    LEFT JOIN user u ON lc.user_id = u.id
    WHERE lc.id = ?
  `,
    [rawId]
  )

  if (!targetRow) {
    throw createError({
      statusCode: 404,
      statusMessage: '해당 장소를 찾을 수 없습니다.'
    })
  }

  const isOrgShared = Boolean(actor.activeOrgId && targetRow.organization_id === actor.activeOrgId)
  const isSystem = !isOrgShared && isSystemLocationCandidate(targetRow)
  if (!isSystem && !isOrgShared && targetRow.user_id !== actor.userId && !actor.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: '접근 권한이 없는 장소입니다.'
    })
  }

  // 조직 공유 장소의 개별 OFF(0)도 영구 유지되도록 enabled(1/0) upsert
  await db.run(
    `
    INSERT INTO user_owntracks_places (user_id, location_id, enabled, created_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, location_id) DO UPDATE SET enabled = excluded.enabled
  `,
    [actor.userId, rawId, enabled ? 1 : 0]
  )

  return {
    success: true,
    id: rawId,
    enabled
  }
})

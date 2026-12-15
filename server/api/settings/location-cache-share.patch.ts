import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { isSystemLocationCandidate } from '../../utils/locationMatcher'
import { isOrgAdminOrOwner, resolveLocationActor } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const rawId = Number(body.id)
  const shared = Boolean(body.shared)

  if (!Number.isInteger(rawId) || rawId <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 장소 ID가 필요합니다.'
    })
  }

  const actor = await resolveLocationActor(event)
  if (!actor.isAuthenticated || !actor.activeOrgId) {
    throw createError({
      statusCode: 400,
      statusMessage: '활성 조직이 필요합니다.'
    })
  }

  const canShare = await isOrgAdminOrOwner(actor.userId, actor.activeOrgId)
  if (!canShare) {
    throw createError({
      statusCode: 403,
      statusMessage: '조직 관리자(Owner/Admin)만 장소를 조직에 공유할 수 있습니다.'
    })
  }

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

  const isAlreadyInMyOrg = targetRow.organization_id === actor.activeOrgId
  const isMyOwn = targetRow.user_id === actor.userId
  const isSystem = isSystemLocationCandidate(targetRow)

  if (!isMyOwn && !isAlreadyInMyOrg && !(actor.isAdmin && isSystem)) {
    throw createError({
      statusCode: 403,
      statusMessage: '본인이 등록했거나 현재 조직에 공유된 커스텀 장소만 변경할 수 있습니다.'
    })
  }

  await db.run(
    'UPDATE location_cache SET organization_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [shared ? actor.activeOrgId : null, rawId]
  )

  clearMemoryCache()

  return {
    success: true,
    id: rawId,
    organization_id: shared ? actor.activeOrgId : null,
    shared
  }
})

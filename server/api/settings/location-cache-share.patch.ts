import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { findPlaceById, PRIVATE_ORG_ID } from '../../utils/placeStore'
import { isSystemLocationCandidate } from '../../utils/locationMatcher'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { placeShareToggleSchema } from '#shared/schemas/settings'
import { apiError } from '../../utils/apiError'

export default defineEventHandler(async (event) => {
  const { id: rawId, shared } = await readBodyWith(event, placeShareToggleSchema)

  const actor = await resolveLocationActor(event)
  if (!actor.activeOrgId) {
    throw createError({
      statusCode: 400,
      statusMessage: '활성 조직이 필요합니다.'
    })
  }

  const db = await getDb()
  const targetRow = await findPlaceById(db, rawId)

  if (!targetRow) {
    throw createError({
      statusCode: 404,
      statusMessage: '해당 장소를 찾을 수 없습니다.'
    })
  }

  // 개인 장소는 등록한 본인만 조직 공유/해제 가능 (시스템 공용 장소는 관리자만)
  const isMyOwn = targetRow.user_id === actor.userId
  const isSystem = isSystemLocationCandidate(targetRow)
  if (!(isSystem ? actor.isAdmin : isMyOwn)) {
    throw apiError(403, 'PLACE_SHARE_NOT_OWNER', '본인이 등록한 장소만 조직에 공유할 수 있습니다.')
  }

  // 공유를 바꿔도 edited_at 은 그대로 둠 (앱과 맞추는 것은 이름·주소·좌표·반경뿐)
  const organizationId = shared ? actor.activeOrgId : PRIVATE_ORG_ID
  await db.run(
    'UPDATE location_cache SET organization_id = ?, updated_at = ? WHERE id = ?',
    [organizationId, Date.now(), rawId]
  )

  clearMemoryCache()

  return {
    success: true,
    id: rawId,
    organization_id: organizationId,
    shared
  }
})

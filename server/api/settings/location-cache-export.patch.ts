import { getDb } from '../../utils/db'
import { findPlaceById } from '../../utils/placeStore'
import { isSystemLocationCandidate } from '../../utils/locationMatcher'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { placeExportToggleSchema } from '#shared/schemas/settings'

export default defineEventHandler(async (event) => {
  const { id: rawId, enabled } = await readBodyWith(event, placeExportToggleSchema)

  const actor = await resolveLocationActor(event)
  const db = await getDb()

  const targetRow = await findPlaceById(db, rawId)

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

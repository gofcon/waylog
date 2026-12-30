import { createPlaceGroupSchema } from '#shared/schemas/settings'
import { apiError } from '../../utils/apiError'
import { getDb } from '../../utils/db'
import { ensureGroup, findGroupByName, resolvePlaceOwnerId } from '../../utils/placeStore'
import { writePlaceFileInBackground } from '../../utils/placeFileSync'
import { changeGroupItems } from '../../utils/placeGroupItems'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'

/** 장소 묶음 만들기: 일반 계정은 내 묶음, 관리자는 시스템 묶음 */
export default defineEventHandler(async (event) => {
  const { name, placeIds } = await readBodyWith(event, createPlaceGroupSchema)
  const actor = await resolveLocationActor(event)
  const db = await getDb()
  const ownerId = await resolvePlaceOwnerId(db, actor)
  if (await findGroupByName(db, ownerId, name)) {
    throw apiError(409, 'PLACE_GROUP_NAME_TAKEN', '같은 이름의 장소 묶음이 있습니다.')
  }
  const group = await ensureGroup(db, ownerId, name)
  const { added } = await changeGroupItems(db, actor, group.id, { addIds: placeIds })
  await writePlaceFileInBackground(db, actor)
  return { success: true, uid: group.uid, name: group.name, added }
})

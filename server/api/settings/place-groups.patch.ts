import { updatePlaceGroupSchema } from '#shared/schemas/settings'
import { apiError } from '../../utils/apiError'
import { getDb } from '../../utils/db'
import { findGroupByName, requireEditableGroup, touchGroupStatement } from '../../utils/placeStore'
import { writePlaceFileInBackground } from '../../utils/placeFileSync'
import { changeGroupItems } from '../../utils/placeGroupItems'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'

/** 장소 그룹 고치기: 이름 바꾸기, 장소 넣고 빼기 */
export default defineEventHandler(async (event) => {
  const { uid, name, addIds, removeIds } = await readBodyWith(event, updatePlaceGroupSchema)
  const actor = await resolveLocationActor(event)
  const db = await getDb()
  const group = await requireEditableGroup(db, actor, uid)

  if (name && name !== group.name) {
    if (await findGroupByName(db, group.user_id, name)) {
      throw apiError(409, 'PLACE_GROUP_NAME_TAKEN', '같은 이름의 장소 그룹이 있습니다.')
    }
    await db.batch([
      { sql: 'UPDATE place_groups SET name = ? WHERE id = ?', args: [name, group.id] },
      touchGroupStatement(group.id)
    ])
  }
  const { added, removed } = await changeGroupItems(db, actor, group.id, { addIds, removeIds })
  await writePlaceFileInBackground(db, actor)
  return { success: true, uid, name: name ?? group.name, added, removed }
})

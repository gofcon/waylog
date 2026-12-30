import { placeSendSelectionSchema } from '#shared/schemas/storage'
import { getDb } from '../../../utils/db'
import { writePlaceFileInBackground, type PlaceSendSelection } from '../../../utils/placeFileSync'
import { loadPlaceSyncState } from '../../../utils/placeSyncState'
import { resolveLocationActor } from '../../../utils/security'
import { requireUserStorage } from '../../../utils/userStorage'
import { readBodyWith } from '../../../utils/validation'

/** 앱에 보낼 시스템 장소 고르기. 저장하면 glog.json 을 다시 씀 */
export default defineEventHandler(async (event) => {
  const selection: PlaceSendSelection = await readBodyWith(event, placeSendSelectionSchema)
  const actor = await resolveLocationActor(event)
  const db = await getDb()
  await requireUserStorage(db, actor.userId)
  await db.run('UPDATE user_storages SET place_groups_json = ? WHERE user_id = ?', [JSON.stringify(selection), actor.userId])
  await writePlaceFileInBackground(db, actor)
  return loadPlaceSyncState(db, actor)
})

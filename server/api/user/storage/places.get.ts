import { getDb } from '../../../utils/db'
import { loadPlaceSyncState } from '../../../utils/placeSyncState'
import { resolveLocationActor } from '../../../utils/security'

/** 앱과 장소 맞추기: 앱에 보낼 시스템 그룹과 마지막 결과 */
export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event)
  setHeader(event, 'Cache-Control', 'no-store')
  return loadPlaceSyncState(await getDb(), actor)
})

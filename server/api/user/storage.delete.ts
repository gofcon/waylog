import { getDb } from '../../utils/db'
import { unlinkGsync } from '../../utils/gsyncLink'
import { getUserStorageRow } from '../../utils/userStorage'
import { toUserStorageState } from '../../utils/userStorageState'

/** 내 개인 저장소 연결 해제. 저장소의 파일은 건드리지 않음 (가져온 기록도 그대로). gsync 로 연결했으면 gsync 쪽 연결도 끊음 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  await unlinkGsync(await getUserStorageRow(db, session.user.id))
  await db.batch([
    { sql: 'DELETE FROM user_storages WHERE user_id = ?', args: [session.user.id] },
    { sql: 'DELETE FROM user_storage_files WHERE user_id = ?', args: [session.user.id] }
  ])
  return toUserStorageState(undefined)
})

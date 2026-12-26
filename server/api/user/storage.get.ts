import { getDb } from '../../utils/db'
import { getGsyncServerUrl } from '../../utils/gsyncLink'
import { getUserStorageRow } from '../../utils/userStorage'
import { toUserStorageState } from '../../utils/userStorageState'

/** 내 개인 저장소 설정 (비밀 키 제외) */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  setHeader(event, 'Cache-Control', 'no-store')
  const db = await getDb()
  return { ...toUserStorageState(await getUserStorageRow(db, session.user.id)), gsyncAvailable: Boolean(await getGsyncServerUrl(db)) }
})

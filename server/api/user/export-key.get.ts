import { getDb } from '../../utils/db'
import { listExportKeys, MAX_EXPORT_KEYS } from '../../utils/exportKey'

/** 내 데이터 내보내기 API 키 목록 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const keys = await listExportKeys(await getDb(), session.user.id)
  return { keys, maxKeys: MAX_EXPORT_KEYS }
})

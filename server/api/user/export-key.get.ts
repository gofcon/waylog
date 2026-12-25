import { getDb } from '../../utils/db'
import { getExportKeyRow, toExportKeyState } from '../../utils/exportKey'

/** 내 데이터 내보내기 API 키 상태 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  return toExportKeyState(await getExportKeyRow(await getDb(), session.user.id))
})

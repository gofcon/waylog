import { getDb } from '../../utils/db'
import { getExportKeyRow, issueExportKey, toExportKeyState } from '../../utils/exportKey'

/** 내보내기 API 키 발급 · 재발급 (예전 키는 바로 못 씀). 키는 이 응답에서만 나옴 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = await getDb()
  const token = await issueExportKey(db, session.user.id)
  return { ...toExportKeyState(await getExportKeyRow(db, session.user.id)), token }
})

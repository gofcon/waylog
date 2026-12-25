import { getDb } from '../../utils/db'
import { toExportKeyState } from '../../utils/exportKey'

/** 내보내기 API 키 삭제 (이 키를 쓰던 앱은 더 이상 받아 가지 못함) */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  await (await getDb()).run('DELETE FROM user_export_keys WHERE user_id = ?', [session.user.id])
  return toExportKeyState(null)
})

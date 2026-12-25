import { getDb } from '../../utils/db'
import { issueExportKey, listExportKeys, MAX_EXPORT_KEYS } from '../../utils/exportKey'

/** 내보내기 API 키 추가 발급 (기존 키 유지). 키 본문은 이 응답에서만 반환 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<{ name?: string } | undefined>(event).catch(() => undefined)
  const name = typeof body?.name === 'string' ? body.name : ''
  const db = await getDb()
  const { key, token } = await issueExportKey(db, session.user.id, name)
  const keys = await listExportKeys(db, session.user.id)
  return { key, token, keys, maxKeys: MAX_EXPORT_KEYS }
})

import { getDb } from '../../utils/db'
import { deleteExportKey, listExportKeys, MAX_EXPORT_KEYS } from '../../utils/exportKey'

/** 지정한 내보내기 API 키 1개 삭제 (다른 키는 그대로 유지) */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const query = getQuery(event)
  const body = await readBody<{ id?: string } | undefined>(event).catch(() => undefined)
  const keyId = String(query.id || body?.id || '')
  const db = await getDb()
  await deleteExportKey(db, session.user.id, keyId)
  const keys = await listExportKeys(db, session.user.id)
  return { keys, maxKeys: MAX_EXPORT_KEYS }
})

import { getDb } from '../../utils/db'
import { getGsyncServerUrl } from '../../utils/gsyncLink'
import { resolveLocationActor } from '../../utils/security'

/** 관리자: gsync 주소 (사용자는 연결 코드만 넣음) */
export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event)
  if (!actor.isAdmin) throw createError({ statusCode: 403, statusMessage: '관리자만 볼 수 있습니다.' })
  const db = await getDb()
  const row = await db.get<{ value: string }>('SELECT value FROM settings WHERE key = \'gsync_url\'')
  return { url: row?.value || '', effectiveUrl: await getGsyncServerUrl(db), fromEnv: !row?.value && Boolean(process.env.GSYNC_URL) }
})

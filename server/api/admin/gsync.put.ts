import { gsyncServerSchema } from '#shared/schemas/storage'
import { normalizeStorageEndpoint } from '#shared/utils/storageFolders'
import { getDb } from '../../utils/db'
import { getGsyncServerUrl } from '../../utils/gsyncLink'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'

/** 관리자: gsync 주소 저장 (비우면 지움) */
export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event)
  if (!actor.isAdmin) throw createError({ statusCode: 403, statusMessage: '관리자만 바꿀 수 있습니다.' })
  const body = await readBodyWith(event, gsyncServerSchema)
  const db = await getDb()
  if (!body.url) {
    await db.run('DELETE FROM settings WHERE key = \'gsync_url\'')
  } else {
    const url = normalizeStorageEndpoint(body.url)
    if (!url || new URL(url).pathname !== '/') {
      throw createError({ statusCode: 400, statusMessage: 'gsync 주소는 https:// 로 시작하는 사이트 주소여야 합니다. (예: https://gsync.example.com)' })
    }
    await db.run('INSERT INTO settings (key, value) VALUES (\'gsync_url\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [url])
  }
  return { url: body.url ? normalizeStorageEndpoint(body.url) : '', effectiveUrl: await getGsyncServerUrl(db), fromEnv: !body.url && Boolean(process.env.GSYNC_URL) }
})

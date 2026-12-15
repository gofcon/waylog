import {
  INTERNAL_ONLY_SETTING_KEYS,
  MASKED_SETTING_KEYS,
  resolveLocationActor
} from '../../utils/security'
import { getS3Config } from '../../utils/s3Client'

export default defineEventHandler(async (event) => {
  const [db, actor] = await Promise.all([
    getDb(),
    resolveLocationActor(event)
  ])
  const rows = await db.all<{ key: string, value: string }>('SELECT key, value FROM settings')

  const settings: Record<string, string> = {}
  const secretStatus: Record<string, boolean> = {
    kakao_api_key: Boolean(process.env.KAKAO_REST_API_KEY?.trim()),
    relay_token: Boolean(process.env.RELAY_TOKEN?.trim()),
    whatsapp_app_secret: Boolean(process.env.WHATSAPP_APP_SECRET?.trim()),
    whatsapp_access_token: Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim())
  }

  for (const r of rows) {
    if (INTERNAL_ONLY_SETTING_KEYS.has(r.key)) {
      continue
    }
    if (MASKED_SETTING_KEYS.has(r.key)) {
      if (r.value && r.value.trim()) {
        secretStatus[r.key] = true
      }
      settings[r.key] = ''
      continue
    }
    settings[r.key] = r.value
  }

  if (!settings.relay_url && process.env.RELAY_URL) {
    settings.relay_url = process.env.RELAY_URL
  }

  const s3Cfg = getS3Config()

  return {
    settings,
    isAdmin: actor.isAdmin,
    secretStatus,
    envStatus: {
      kakao_api_key: Boolean(process.env.KAKAO_REST_API_KEY?.trim()),
      relay_url: Boolean(process.env.RELAY_URL?.trim()),
      relay_token: Boolean(process.env.RELAY_TOKEN?.trim()),
      whatsapp_verify_token: Boolean(process.env.WHATSAPP_VERIFY_TOKEN?.trim()),
      whatsapp_app_secret: Boolean(process.env.WHATSAPP_APP_SECRET?.trim()),
      whatsapp_access_token: Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim()),
      whatsapp_allowed_numbers: Boolean(process.env.WHATSAPP_ALLOWED_NUMBERS?.trim()),
      whatsapp_user_map: Boolean(process.env.WHATSAPP_USER_MAP?.trim())
    },
    runtimeInfo: {
      isVercel: db.isVercel,
      isCloudDb: db.isCloud,
      dbProvider: db.provider,
      dbTargetLabel: db.dbTargetLabel,
      s3Configured: Boolean(s3Cfg),
      s3Bucket: s3Cfg?.bucket || ''
    }
  }
})

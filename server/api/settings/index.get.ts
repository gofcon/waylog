import { ADMIN_ONLY_READ_SETTING_KEYS, INTERNAL_ONLY_SETTING_KEYS, MASKED_SETTING_KEYS, resolveLocationActor } from '../../utils/security'
import { getUserStorageRow } from '../../utils/userStorage'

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
    whatsapp_access_token: Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim()),
    telegram_bot_token: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim())
  }

  for (const r of rows) {
    if (INTERNAL_ONLY_SETTING_KEYS.has(r.key)) {
      continue
    }
    if (!actor.isAdmin && ADMIN_ONLY_READ_SETTING_KEYS.has(r.key)) {
      settings[r.key] = ''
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
  if (!settings.whatsapp_business_number && process.env.WHATSAPP_BUSINESS_NUMBER) {
    settings.whatsapp_business_number = process.env.WHATSAPP_BUSINESS_NUMBER
  }
  if (!settings.telegram_bot_username && process.env.TELEGRAM_BOT_USERNAME) {
    settings.telegram_bot_username = process.env.TELEGRAM_BOT_USERNAME.replace(/^@/, '')
  }

  // 저장소: 내 개인 저장소 (시스템 공용 저장소 없음)
  const storageRow = actor.userId ? await getUserStorageRow(db, actor.userId) : undefined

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
      whatsapp_user_map: Boolean(process.env.WHATSAPP_USER_MAP?.trim()),
      whatsapp_business_number: Boolean(process.env.WHATSAPP_BUSINESS_NUMBER?.trim()),
      telegram_bot_token: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      telegram_bot_username: Boolean(process.env.TELEGRAM_BOT_USERNAME?.trim()),
      telegram_webhook_secret: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim())
    },
    runtimeInfo: {
      isVercel: db.isVercel,
      isCloudDb: db.isCloud,
      dbProvider: db.provider,
      dbTargetLabel: db.dbTargetLabel,
      s3Configured: Boolean(storageRow),
      s3Bucket: storageRow?.bucket || ''
    }
  }
})

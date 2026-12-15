import { getDb } from '../../utils/db'
import { resolveLocationActor } from '../../utils/security'

/**
 * 현재 로그인 사용자의 개인 WhatsApp 연동 상태 및 시스템 WhatsApp API 활성화 여부 조회
 */
export default defineEventHandler(async (event) => {
  const [db, actor] = await Promise.all([
    getDb(),
    resolveLocationActor(event)
  ])

  const settingRows = await db.all<{ key: string, value: string }>(
    `SELECT key, value FROM settings
     WHERE key IN ('whatsapp_verify_token', 'whatsapp_app_secret', 'whatsapp_access_token', 'whatsapp_business_number')`
  )
  const settingsMap: Record<string, string> = {}
  for (const r of settingRows) {
    settingsMap[r.key] = (r.value || '').trim()
  }

  const systemConfigured = Boolean(
    process.env.WHATSAPP_VERIFY_TOKEN?.trim()
    || process.env.WHATSAPP_APP_SECRET?.trim()
    || process.env.WHATSAPP_ACCESS_TOKEN?.trim()
    || settingsMap.whatsapp_verify_token
    || settingsMap.whatsapp_app_secret
    || settingsMap.whatsapp_access_token
  )

  const businessNumber = process.env.WHATSAPP_BUSINESS_NUMBER?.trim() || settingsMap.whatsapp_business_number || ''

  let linkedUserCount: number | undefined
  if (actor.isAdmin) {
    const countRow = await db.get<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM user_whatsapp_links WHERE enabled = 1'
    )
    linkedUserCount = countRow?.cnt || 0
  }

  if (!actor.isAuthenticated || !actor.userId) {
    return {
      isAuthenticated: false,
      systemConfigured,
      businessNumber,
      linked: false,
      phoneNumber: '',
      enabled: false,
      updatedAt: null,
      ...(linkedUserCount !== undefined ? { linkedUserCount } : {})
    }
  }

  const row = await db.get<{ phone_number: string, enabled: number, updated_at?: string | null }>(
    'SELECT phone_number, enabled, updated_at FROM user_whatsapp_links WHERE user_id = ?',
    [actor.userId]
  )

  return {
    isAuthenticated: true,
    systemConfigured,
    businessNumber,
    linked: Boolean(row?.phone_number),
    phoneNumber: row?.phone_number || '',
    enabled: row ? Number(row.enabled) === 1 : false,
    updatedAt: row?.updated_at || null,
    ...(linkedUserCount !== undefined ? { linkedUserCount } : {})
  }
})

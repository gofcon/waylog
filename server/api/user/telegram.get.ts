import { randomBytes } from 'node:crypto'
import { getDb } from '../../utils/db'
import { resolveLocationActor } from '../../utils/security'

function generateTelegramLinkCode(): string {
  return `tg_${randomBytes(6).toString('hex')}`
}

/**
 * 현재 로그인 사용자의 개인 Telegram 메모 연동 상태 및 봇 연결 코드 조회
 */
export default defineEventHandler(async (event) => {
  const [db, actor] = await Promise.all([
    getDb(),
    resolveLocationActor(event)
  ])

  const settingRows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'telegram_bot_token\', \'telegram_bot_username\')'
  )
  const settingsMap: Record<string, string> = {}
  for (const r of settingRows) {
    settingsMap[r.key] = (r.value || '').trim()
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || settingsMap.telegram_bot_token || ''
  const botUsername = (process.env.TELEGRAM_BOT_USERNAME?.trim() || settingsMap.telegram_bot_username || '').replace(/^@/, '')
  const systemConfigured = Boolean(botToken)

  let linkedUserCount: number | undefined
  if (actor.isAdmin) {
    const cnt = await db.get<{ count: number }>(
      'SELECT COUNT(*) as count FROM user_telegram_links WHERE chat_id IS NOT NULL AND chat_id != \'\' AND enabled = 1'
    )
    linkedUserCount = Number(cnt?.count || 0)
  }

  if (!actor.isAuthenticated) {
    return {
      isAuthenticated: false,
      systemConfigured,
      botUsername,
      linked: false,
      chatId: '',
      telegramUsername: '',
      telegramFirstName: '',
      linkCode: '',
      enabled: false,
      updatedAt: null,
      linkedUserCount
    }
  }

  let row = await db.get<{
    link_code: string
    chat_id?: string | null
    telegram_username?: string | null
    telegram_first_name?: string | null
    enabled: number
    updated_at?: string | null
  }>(
    `SELECT link_code, chat_id, telegram_username, telegram_first_name, enabled, updated_at
     FROM user_telegram_links
     WHERE user_id = ?`,
    [actor.userId]
  )

  // 로그인 사용자에게 고정 연결 코드가 없으면 1회 자동 발급 (이후 영구 유지)
  if (!row) {
    const linkCode = generateTelegramLinkCode()
    await db.run(
      `INSERT INTO user_telegram_links (user_id, link_code, enabled, updated_at)
       VALUES (?, ?, 1, CURRENT_TIMESTAMP)`,
      [actor.userId, linkCode]
    )
    row = {
      link_code: linkCode,
      chat_id: null,
      telegram_username: null,
      telegram_first_name: null,
      enabled: 1,
      updated_at: null
    }
  }

  return {
    isAuthenticated: true,
    systemConfigured,
    botUsername,
    linked: Boolean(row.chat_id),
    chatId: row.chat_id || '',
    telegramUsername: row.telegram_username || '',
    telegramFirstName: row.telegram_first_name || '',
    linkCode: row.link_code,
    enabled: Number(row.enabled) === 1,
    updatedAt: row.updated_at || null,
    linkedUserCount
  }
})

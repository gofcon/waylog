import { randomBytes } from 'node:crypto'
import { getDb } from '../../utils/db'
import { requireAuthSession } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { telegramLinkSchema } from '#shared/schemas/settings'

function generateTelegramLinkCode(): string {
  return `tg_${randomBytes(6).toString('hex')}`
}

/**
 * 현재 로그인 사용자의 Telegram 메모 연동 사용 여부(ON/OFF) 및 Chat ID 수동 저장
 * - 사용 중지(OFF) 후 다시 켜도 기존 link_code와 chat_id가 그대로 유지됨
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id

  const body = await readBodyWith(event, telegramLinkSchema)

  const db = await getDb()
  const existing = await db.get<{
    link_code: string
    chat_id?: string | null
    telegram_username?: string | null
    telegram_first_name?: string | null
    enabled: number
  }>(
    'SELECT link_code, chat_id, telegram_username, telegram_first_name, enabled FROM user_telegram_links WHERE user_id = ?',
    [userId]
  )

  const linkCode = existing?.link_code || generateTelegramLinkCode()
  const enabled = body?.enabled === undefined
    ? (existing ? Number(existing.enabled) === 1 : true)
    : Boolean(body.enabled)

  let nextChatId = existing?.chat_id || null
  if (typeof body?.chatId === 'string') {
    const cleaned = body.chatId.trim().replace(/[^0-9-]/g, '')
    if (cleaned) {
      const conflict = await db.get<{ user_id: string }>(
        'SELECT user_id FROM user_telegram_links WHERE chat_id = ? AND user_id != ?',
        [cleaned, userId]
      )
      if (conflict) {
        throw createError({
          statusCode: 409,
          statusMessage: '이미 다른 계정에 연결된 Telegram Chat ID입니다.'
        })
      }
      nextChatId = cleaned
    }
  }

  await db.run(
    `INSERT INTO user_telegram_links (user_id, link_code, chat_id, enabled, updated_at)
     VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       chat_id = COALESCE(excluded.chat_id, user_telegram_links.chat_id),
       enabled = excluded.enabled,
       updated_at = CURRENT_TIMESTAMP`,
    [userId, linkCode, nextChatId, enabled ? 1 : 0]
  )

  return {
    success: true,
    linked: Boolean(nextChatId),
    chatId: nextChatId || '',
    linkCode,
    enabled
  }
})

import { getDb } from '../../utils/db'
import { requireAuthSession } from '../../utils/security'
import { normalizeWhatsAppPhone } from '../../utils/whatsappParser'
import { readBodyWith } from '../../utils/validation'
import { whatsappLinkSchema } from '#shared/schemas/settings'

/**
 * 현재 로그인 사용자의 개인 WhatsApp 전화번호 연결 및 수신 사용 여부(ON/OFF) 저장
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id

  const body = await readBodyWith(event, whatsappLinkSchema)

  const db = await getDb()
  const existing = await db.get<{ phone_number: string, enabled: number }>(
    'SELECT phone_number, enabled FROM user_whatsapp_links WHERE user_id = ?',
    [userId]
  )

  // phoneNumber가 비어있고 기존 레코드가 있으면서 enabled만 변경하는 요청도 허용
  const rawPhone = body?.phoneNumber !== undefined ? body.phoneNumber : existing?.phone_number
  const phoneDigits = normalizeWhatsAppPhone(rawPhone)

  if (!phoneDigits || phoneDigits.length < 8 || phoneDigits.length > 15) {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 WhatsApp 전화번호(국가번호 포함 숫자 8~15자리, 예: 821012345678)를 입력해 주세요.'
    })
  }

  const conflict = await db.get<{ user_id: string }>(
    'SELECT user_id FROM user_whatsapp_links WHERE phone_number = ? AND user_id != ?',
    [phoneDigits, userId]
  )
  if (conflict) {
    throw createError({
      statusCode: 409,
      statusMessage: '이미 다른 계정에 등록된 WhatsApp 전화번호입니다.'
    })
  }

  const enabled = body?.enabled === undefined
    ? (existing ? Number(existing.enabled) === 1 : true)
    : Boolean(body.enabled)
  const enabledInt = enabled ? 1 : 0

  await db.run(
    `INSERT INTO user_whatsapp_links (user_id, phone_number, enabled, updated_at)
     VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       phone_number = excluded.phone_number,
       enabled = excluded.enabled,
       updated_at = CURRENT_TIMESTAMP`,
    [userId, phoneDigits, enabledInt]
  )

  return {
    success: true,
    linked: true,
    phoneNumber: phoneDigits,
    enabled
  }
})

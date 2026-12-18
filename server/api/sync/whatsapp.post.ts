import { getDb } from '../../utils/db'
import { getS3Config } from '../../utils/s3Client'
import { ingestWhatsAppMessage, resolveMappedUserId, type WhatsAppIngestContext } from '../../utils/whatsappIngest'
import {
  extractWhatsAppMessages,
  parseWhatsAppAllowedNumbers,
  parseWhatsAppUserMap,
  verifyWhatsAppSignature
} from '../../utils/whatsappParser'
import { tryAutoLinkNodes } from '../../utils/nodeLinks'

/**
 * Meta WhatsApp Cloud API Webhook 수신 엔드포인트 (POST /api/sync/whatsapp)
 * - 모든 수신 항목은 활동 내역(/activity, is_applied = 0)에 먼저 적재되어 검토 후 일기에 선택 반영됩니다.
 * - 텍스트 메시지: 지출 패턴 자동 판별 시 지출 이벤트로, 일반 텍스트는 메모 이벤트로 저장
 * - 위치 공유 메시지: 역지오코딩 후 방문 위치 이벤트로 저장
 * - 이미지 메시지: WHATSAPP_ACCESS_TOKEN (+ Vercel에서는 S3/R2) 설정 시 사진 파일까지 자동 첨부
 */
export default defineEventHandler(async (event) => {
  const rawBody = await readRawBody(event, false)
  const rawBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8')

  const db = await getDb()
  const waSettingRows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'whatsapp_app_secret\', \'whatsapp_allowed_numbers\', \'whatsapp_user_map\', \'whatsapp_access_token\')'
  )
  const waSettings: Record<string, string> = {}
  for (const r of waSettingRows) {
    waSettings[r.key] = (r.value || '').trim()
  }

  // WHATSAPP_APP_SECRET (환경변수 우선, DB settings 폴백)으로 Meta X-Hub-Signature-256 서명 필수 검증
  // 세션 없이 호출되는 공개 웹훅이므로 App Secret 미설정 시에도 거부
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || waSettings.whatsapp_app_secret || ''
  if (!appSecret) {
    throw createError({
      statusCode: 503,
      statusMessage: 'WhatsApp App Secret이 설정되지 않아 웹훅을 받을 수 없습니다. 관리자 설정에서 App Secret을 입력해 주세요.'
    })
  }
  const signature = getHeader(event, 'x-hub-signature-256')
  if (!verifyWhatsAppSignature(rawBuffer, signature, appSecret)) {
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않은 WhatsApp 웹훅 서명(X-Hub-Signature-256)입니다.'
    })
  }

  let payload: unknown
  try {
    payload = JSON.parse(rawBuffer.toString('utf8') || '{}')
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 JSON 요청 본문이 필요합니다.'
    })
  }

  const messages = extractWhatsAppMessages(payload)
  if (messages.length === 0) {
    // 읽음/전송 상태(statuses) 웹훅은 즉시 200 OK 반환
    return { success: true, received: 0, saved: 0, skipped: 0 }
  }

  const allowedNumbers = parseWhatsAppAllowedNumbers(
    process.env.WHATSAPP_ALLOWED_NUMBERS?.trim() || waSettings.whatsapp_allowed_numbers
  )
  const userMap = parseWhatsAppUserMap(
    process.env.WHATSAPP_USER_MAP?.trim() || waSettings.whatsapp_user_map
  )
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || waSettings.whatsapp_access_token || ''

  // 사용자별 개인 WhatsApp 연결(user_whatsapp_links) 조회 (번호 -> { user_id, enabled })
  const userLinkRows = await db.all<{ user_id: string, phone_number: string, enabled: number }>(
    'SELECT user_id, phone_number, enabled FROM user_whatsapp_links'
  )
  const userLinkByPhone = new Map<string, { userId: string, enabled: boolean }>()
  for (const r of userLinkRows) {
    if (r.phone_number) {
      userLinkByPhone.set(r.phone_number, {
        userId: r.user_id,
        enabled: Number(r.enabled) === 1
      })
    }
  }

  const ctx: WhatsAppIngestContext = { accessToken, s3: getS3Config() }

  let savedCount = 0

  const savedDates = new Set<string>()
  let skippedCount = 0

  for (const msg of messages) {
    const personalLink = userLinkByPhone.get(msg.from)
    let resolvedUserId: string | null

    if (personalLink) {
      // 사용자가 본인 WhatsApp 수신을 꺼둔 경우 즉시 스킵 (관리자 화이트리스트보다 개인 opt-out 우선)
      if (!personalLink.enabled) {
        skippedCount++
        continue
      }
      resolvedUserId = personalLink.userId
    } else {
      if (allowedNumbers.size > 0 && !allowedNumbers.has(msg.from)) {
        skippedCount++
        continue
      }
      resolvedUserId = await resolveMappedUserId(db, msg.from, userMap)
      // 개인 번호 연결을 사용하는 환경에서 미등록·미허용 발신자는 차단
      if (allowedNumbers.size === 0 && userLinkByPhone.size > 0 && !resolvedUserId) {
        skippedCount++
        continue
      }
    }

    const result = await ingestWhatsAppMessage(db, msg, resolvedUserId, ctx)
    if (result === 'saved') {
      savedCount++
      savedDates.add(msg.dateStr)
    } else skippedCount++
  }

  // 메모·미디어를 같은 날 방문 노드에 연결 (지출은 ingestExpenseEvent 에서 처리)
  await tryAutoLinkNodes(db, savedDates, 'whatsapp')

  return {
    success: true,
    received: messages.length,
    saved: savedCount,
    skipped: skippedCount
  }
})

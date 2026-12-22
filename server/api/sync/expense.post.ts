import { timingSafeTokenEqual } from '../../utils/security'
import { ingestExpenseEvent } from '../../utils/expenseIngest'
import { parseFlexibleWebhookBody } from '../../utils/expenseParser'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const rawBody = await readRawBody(event, 'utf8').catch(() => '')
  const contentType = getHeader(event, 'content-type') || ''
  const body = parseFlexibleWebhookBody(rawBody || '', contentType)
  const db = await getDb()

  const authHeader = getHeader(event, 'authorization') || ''
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  const headerToken = (getHeader(event, 'x-webhook-token') || '').trim()
  const queryToken = typeof query.token === 'string' ? query.token.trim() : ''
  const providedToken = bearerToken || headerToken || queryToken

  if (!providedToken) {
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않거나 누락된 웹훅 토큰입니다.'
    })
  }

  // 1) 개인 전용 웹훅 토큰(user_expense_webhooks) 우선 매칭
  const personalWebhook = await db.get<{ user_id: string, enabled: number }>(
    'SELECT user_id, enabled FROM user_expense_webhooks WHERE token = ?',
    [providedToken]
  )

  let resolvedUserId: string | undefined
  let matchedPersonalUserId: string | null = null

  if (personalWebhook) {
    if (Number(personalWebhook.enabled) !== 1) {
      throw createError({
        statusCode: 403,
        statusMessage: '사용자가 결제 푸시 수신을 일시 중지했습니다.'
      })
    }
    resolvedUserId = personalWebhook.user_id
    matchedPersonalUserId = personalWebhook.user_id
  } else {
    // 2) 레거시 공용 웹훅 토큰 폴백 (환경변수 우선, DB settings 폴백)
    const settingRow = await db.get<{ value?: string }>(
      'SELECT value FROM settings WHERE key = \'expense_webhook_token\''
    )
    const configuredToken = process.env.EXPENSE_WEBHOOK_TOKEN?.trim() || settingRow?.value?.trim()

    if (!configuredToken) {
      throw createError({
        statusCode: 401,
        statusMessage: '유효하지 않은 웹훅 토큰입니다.'
      })
    }

    if (!timingSafeTokenEqual(providedToken, configuredToken)) {
      throw createError({
        statusCode: 401,
        statusMessage: '유효하지 않거나 누락된 웹훅 토큰입니다.'
      })
    }

    if (typeof body.userId === 'string' && body.userId.trim()) {
      resolvedUserId = body.userId.trim()
    }
  }

  const hasRaw = Boolean(body.rawText || body.rawSms || body.notificationBody || body.notificationTitle)
  const hasStructured = Boolean(body.merchant || body.title || body.amount)
  if (!hasRaw && !hasStructured) {
    throw createError({
      statusCode: 400,
      statusMessage: '결제 정보(merchant/amount) 또는 푸시 원문(rawText/notificationBody)이 필요합니다.'
    })
  }

  // 레거시 공용 토큰 사용 시 기기 식별자(tracker_id / device_id)로 사용자 자동 매핑
  const deviceId = typeof body.deviceId === 'string'
    ? body.deviceId.trim()
    : (typeof body.trackerId === 'string' ? body.trackerId.trim() : undefined)

  if (!resolvedUserId && deviceId) {
    const dev = await db.get<{ user_id?: string }>(
      `
      SELECT user_id FROM user_devices
      WHERE LOWER(device_id) = LOWER(?) OR LOWER(tracker_id) = LOWER(?)
      LIMIT 1
    `,
      [deviceId, deviceId]
    )
    if (dev?.user_id) resolvedUserId = dev.user_id
  }

  const result = await ingestExpenseEvent(db, {
    title: typeof body.title === 'string' ? body.title : undefined,
    merchant: typeof body.merchant === 'string' ? body.merchant : undefined,
    amount: typeof body.amount === 'number' || typeof body.amount === 'string' ? body.amount : undefined,
    payMethod: typeof body.payMethod === 'string' ? body.payMethod : undefined,
    card: typeof body.card === 'string' ? body.card : undefined,
    category: typeof body.category === 'string' ? body.category : undefined,
    description: typeof body.description === 'string' ? body.description : undefined,
    timestamp: typeof body.timestamp === 'string' ? body.timestamp : undefined,
    rawText: typeof body.rawText === 'string' ? body.rawText : undefined,
    rawSms: typeof body.rawSms === 'string' ? body.rawSms : undefined,
    notificationTitle: typeof body.notificationTitle === 'string' ? body.notificationTitle : undefined,
    notificationBody: typeof body.notificationBody === 'string' ? body.notificationBody : undefined,
    appName: typeof body.appName === 'string' ? body.appName : undefined,
    isCancel: typeof body.isCancel === 'boolean' ? body.isCancel : undefined,
    userId: resolvedUserId,
    deviceId,
    lat: typeof body.lat === 'number' ? body.lat : null,
    lng: typeof body.lng === 'number' ? body.lng : null
  })

  // 결제가 아닌 문자도 '받음'으로 셉니다 (보낸 앱 연결 확인용)
  if (matchedPersonalUserId) {
    await db.run(
      `UPDATE user_expense_webhooks
       SET last_received_at = CURRENT_TIMESTAMP,
           received_count = COALESCE(received_count, 0) + 1
       WHERE user_id = ?`,
      [matchedPersonalUserId]
    )
  }

  const { parsed, matchedLocation, duplicate } = result
  // 결제가 아닌 문자는 저장하지 않지만 200으로 응답해 보낸 앱이 다시 보내지 않게 합니다
  if (result.skipped) {
    return {
      success: true,
      skipped: true,
      reason: 'no_amount',
      message: '금액을 찾지 못해 결제 내역으로 저장하지 않았습니다.'
    }
  }
  return {
    success: true,
    duplicate,
    id: result.id,
    parsed: {
      title: parsed.title,
      merchant: parsed.merchant,
      amount: parsed.amount,
      payMethod: parsed.payMethod,
      category: parsed.category,
      dateStr: parsed.dateStr,
      timestamp: parsed.timestamp,
      isCancel: parsed.isCancel
    },
    matchedLocation: matchedLocation ? matchedLocation.title : null,
    message: duplicate
      ? `${parsed.title} (${parsed.amount.toLocaleString()}원) 내역은 이미 등록되어 있습니다.`
      : `${parsed.title} (${parsed.amount.toLocaleString()}원) 결제 내역이 등록되었습니다.${matchedLocation ? ` (위치 연결: ${matchedLocation.title})` : ''}`
  }
})

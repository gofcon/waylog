import { getDb } from '../../utils/db'
import { ingestExpenseEvent } from '../../utils/expenseIngest'
import { normalizeRelayUrl } from '../../utils/security'

interface RelayExpenseItem {
  title?: string
  merchant?: string
  amount?: number | string
  payMethod?: string
  pay_method?: string
  card?: string
  category?: string
  description?: string
  timestamp?: string
  created_at?: string
  rawText?: string
  raw_text?: string
  notificationTitle?: string
  notification_title?: string
  notificationBody?: string
  notification_body?: string
  appName?: string
  app_name?: string
  isCancel?: boolean
  is_cancel?: boolean
  device_id?: string
  deviceId?: string
  lat?: number
  lng?: number
}

interface RelayExpensesResponse {
  expenses?: RelayExpenseItem[]
  data?: RelayExpenseItem[]
}

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const db = await getDb()

  const rows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'relay_url\', \'relay_token\', \'expense_relay_last_synced_at\')'
  )
  const map: Record<string, string> = {}
  for (const r of rows) map[r.key] = r.value

  const rawRelayUrl = body.url || map.relay_url || process.env.RELAY_URL || ''
  const relayUrl = rawRelayUrl ? normalizeRelayUrl(rawRelayUrl) : ''
  const relayToken = map.relay_token || process.env.RELAY_TOKEN || ''

  if (!relayUrl) {
    throw createError({
      statusCode: 400,
      statusMessage: 'OCI 중계기 서버 주소(RELAY_URL)가 설정되지 않았습니다.'
    })
  }

  const since = body.fullSync ? '' : (map.expense_relay_last_synced_at || '')
  const fetchUrl = new URL(`${relayUrl}/api/expenses`)
  fetchUrl.searchParams.set('limit', '500')
  if (since) fetchUrl.searchParams.set('since', since)

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (relayToken) {
    headers['Authorization'] = `Bearer ${relayToken}`
    headers['X-Relay-Token'] = relayToken
  }

  let res: RelayExpenseItem[] | RelayExpensesResponse
  try {
    res = await $fetch<RelayExpenseItem[] | RelayExpensesResponse>(fetchUrl.toString(), { headers, timeout: 15000 })
  } catch (err: unknown) {
    const e = err as { response?: { status?: number }, statusCode?: number, message?: string }
    const status = e?.response?.status || e?.statusCode
    if (status === 404) {
      throw createError({
        statusCode: 404,
        statusMessage: 'OCI 중계기에 아직 /api/expenses 엔드포인트가 배포되지 않았습니다. 아래 설정 가이드를 참고해 중계기 라우트를 추가해주세요.'
      })
    }
    throw createError({
      statusCode: 502,
      statusMessage: `OCI 중계기 결제 동기화 실패: ${getErrorMessage(err, '연결 오류')}`
    })
  }

  const items: RelayExpenseItem[] = Array.isArray(res) ? res : (Array.isArray(res?.expenses) ? res.expenses : (Array.isArray(res?.data) ? res.data : []))
  let insertedCount = 0
  let duplicateCount = 0
  let linkedLocationCount = 0
  let latestTimestamp = since

  for (const item of items) {
    const deviceId = typeof item.device_id === 'string' ? item.device_id.trim() : (typeof item.deviceId === 'string' ? item.deviceId.trim() : undefined)
    let userId: string | undefined
    if (deviceId) {
      const dev = await db.get<{ user_id?: string }>(
        `
        SELECT user_id FROM user_devices
        WHERE LOWER(device_id) = LOWER(?) OR LOWER(tracker_id) = LOWER(?)
        LIMIT 1
      `,
        [deviceId, deviceId]
      )
      userId = dev?.user_id
    }

    const r = await ingestExpenseEvent(db, {
      title: item.title,
      merchant: item.merchant,
      amount: item.amount,
      payMethod: item.payMethod || item.pay_method,
      card: item.card,
      category: item.category,
      description: item.description,
      timestamp: item.timestamp || item.created_at,
      rawText: item.rawText || item.raw_text,
      notificationTitle: item.notificationTitle || item.notification_title,
      notificationBody: item.notificationBody || item.notification_body,
      appName: item.appName || item.app_name,
      isCancel: Boolean(item.isCancel || item.is_cancel),
      deviceId,
      userId,
      lat: typeof item.lat === 'number' ? item.lat : null,
      lng: typeof item.lng === 'number' ? item.lng : null
    })

    if (r.inserted) insertedCount++
    else if (r.duplicate) duplicateCount++
    if (r.matchedLocation) linkedLocationCount++

    const ts = item.created_at || item.timestamp
    if (typeof ts === 'string' && (!latestTimestamp || ts > latestTimestamp)) {
      latestTimestamp = ts
    }
  }

  if (latestTimestamp) {
    await db.run(
      `
      INSERT INTO settings (key, value) VALUES ('expense_relay_last_synced_at', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `,
      [latestTimestamp]
    )
  }

  return {
    success: true,
    fetchedCount: items.length,
    insertedCount,
    duplicateCount,
    linkedLocationCount,
    message: items.length === 0
      ? 'OCI 중계기에 새로 수신된 카드 결제 푸시가 없습니다.'
      : `총 ${items.length}건 수신 · 신규 ${insertedCount}건 등록 (중복 ${duplicateCount}건 스킵, 위치 자동 연결 ${linkedLocationCount}건)`
  }
})

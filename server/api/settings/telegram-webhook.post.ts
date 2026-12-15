import { randomBytes } from 'node:crypto'
import { getDb } from '../../utils/db'
import { resolveLocationActor } from '../../utils/security'

/**
 * 관리자 전용: Telegram Bot Token 검증(getMe) + Webhook 자동 등록(setWebhook)
 */
export default defineEventHandler(async (event) => {
  const [db, actor] = await Promise.all([
    getDb(),
    resolveLocationActor(event)
  ])

  if (!actor.isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: '관리자만 Telegram 봇 웹훅을 등록할 수 있습니다.'
    })
  }

  const body = (await readBody(event).catch(() => ({}))) as {
    botToken?: string
    webhookUrl?: string
    webhookSecret?: string
  }

  const rows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'telegram_bot_token\', \'telegram_webhook_secret\')'
  )
  const saved: Record<string, string> = {}
  for (const r of rows) {
    saved[r.key] = (r.value || '').trim()
  }

  const botToken = (body?.botToken || '').trim()
    || process.env.TELEGRAM_BOT_TOKEN?.trim()
    || saved.telegram_bot_token
    || ''

  if (!botToken) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Telegram Bot Token을 먼저 입력하거나 저장해 주세요.'
    })
  }

  const webhookUrl = (body?.webhookUrl || '').trim()
  if (!webhookUrl || !/^https:\/\//i.test(webhookUrl)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Telegram 웹훅은 HTTPS 주소(예: https://diary.gactuary.com/api/sync/telegram)만 등록할 수 있습니다.'
    })
  }

  const webhookSecret = (body?.webhookSecret || '').trim()
    || process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
    || saved.telegram_webhook_secret
    || randomBytes(20).toString('hex')

  // 1) getMe로 봇 토큰 유효성 및 username 확인
  const meRes = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/getMe`, {
    signal: AbortSignal.timeout(8000)
  })
  const meJson = (await meRes.json().catch(() => null)) as {
    ok?: boolean
    description?: string
    result?: { username?: string, first_name?: string }
  } | null

  if (!meRes.ok || !meJson?.ok || !meJson?.result?.username) {
    throw createError({
      statusCode: 400,
      statusMessage: `Telegram 봇 토큰 확인 실패: ${meJson?.description || `HTTP ${meRes.status}`}`
    })
  }

  const botUsername = meJson.result.username.replace(/^@/, '')

  // 2) setWebhook 등록
  const whRes = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ['message']
    }),
    signal: AbortSignal.timeout(10000)
  })
  const whJson = (await whRes.json().catch(() => null)) as {
    ok?: boolean
    description?: string
  } | null

  if (!whRes.ok || !whJson?.ok) {
    throw createError({
      statusCode: 502,
      statusMessage: `Telegram 웹훅 등록 실패: ${whJson?.description || `HTTP ${whRes.status}`}`
    })
  }

  // 3) DB settings에 봇 정보 및 시크릿 저장
  const queries: { sql: string, args: string[] }[] = [
    {
      sql: 'INSERT INTO settings (key, value) VALUES (\'telegram_bot_username\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      args: [botUsername]
    },
    {
      sql: 'INSERT INTO settings (key, value) VALUES (\'telegram_webhook_secret\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      args: [webhookSecret]
    }
  ]
  if ((body?.botToken || '').trim()) {
    queries.push({
      sql: 'INSERT INTO settings (key, value) VALUES (\'telegram_bot_token\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      args: [botToken]
    })
  }
  await db.batch(queries)

  return {
    success: true,
    botUsername,
    webhookSecret,
    message: `@${botUsername} 봇 확인 및 웹훅 등록이 완료되었습니다.`
  }
})

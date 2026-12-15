import {
  ALLOWED_SETTING_KEYS,
  MASKED_SETTING_KEYS,
  SECRET_MASK_PLACEHOLDER,
  normalizeRelayUrl,
  resolveLocationActor
} from '../../utils/security'

const ADMIN_ONLY_GPS_SETTING_KEYS = new Set([
  'owntracks_ingest_token',
  'relay_url',
  'relay_token'
])

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw createError({
      statusCode: 400,
      statusMessage: '올바른 설정 객체(JSON)가 필요합니다.'
    })
  }

  const [db, actor] = await Promise.all([
    getDb(),
    resolveLocationActor(event)
  ])
  const entriesToSave: [string, string][] = []

  for (const [key, rawVal] of Object.entries(body)) {
    if (!ALLOWED_SETTING_KEYS.has(key)) {
      continue
    }
    if (!actor.isAdmin && ADMIN_ONLY_GPS_SETTING_KEYS.has(key)) {
      continue
    }

    const val = rawVal == null ? '' : String(rawVal).trim()

    // 민감 키가 빈 문자열이거나 마스킹 플레이스홀더면 기존 DB 값 보존
    if (MASKED_SETTING_KEYS.has(key)) {
      if (!val || val === SECRET_MASK_PLACEHOLDER) {
        continue
      }
    }

    if (key === 'relay_url' && val) {
      entriesToSave.push([key, normalizeRelayUrl(val)])
      continue
    }

    if ((key === 'expense_webhook_token' || key === 'owntracks_ingest_token') && val.length > 0 && val.length < 16) {
      throw createError({
        statusCode: 400,
        statusMessage: '웹훅 보안 토큰은 최소 16자 이상이어야 합니다.'
      })
    }

    entriesToSave.push([key, val])
  }

  const batchQueries: { sql: string, args: (string | number | null)[] }[] = entriesToSave.map(([k, v]) => ({
    sql: `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [k, v]
  }))

  const savedDeviceColor = entriesToSave.find(([k]) => k === 'device_color')?.[1]
  if (savedDeviceColor && actor.isAuthenticated && actor.userId) {
    batchQueries.push({
      sql: 'UPDATE user_devices SET color = ? WHERE user_id = ?',
      args: [savedDeviceColor, actor.userId]
    })
  }

  if (batchQueries.length > 0) {
    await db.batch(batchQueries)
  }

  return { success: true, updatedKeys: entriesToSave.map(([k]) => k) }
})

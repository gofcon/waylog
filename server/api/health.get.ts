import { getDb, isVercelEnvironment } from '../utils/db'
import { isS3Configured } from '../utils/s3Client'

export default defineEventHandler(async (event) => {
  // Tauri 기동 확인용 공개 엔드포인트: 비로그인 요청에는 상태만, 환경·DB 세부 정보는 로그인 사용자에게만 반환
  const session = await getAuthSession(event).catch(() => null)
  const rawTursoUrl = (process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL || '').trim()
  const rawTursoToken = (process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN || '').trim()
  const tursoScheme = rawTursoUrl.includes('://') ? rawTursoUrl.split('://')[0] : ''
  const tursoHost = rawTursoUrl ? rawTursoUrl.replace(/^[^:]+:\/\//i, '').split('/')[0] : ''

  const envCheck = {
    vercelEnv: process.env.VERCEL_ENV || null,
    hasTursoUrl: Boolean(rawTursoUrl),
    tursoScheme: tursoScheme || null,
    tursoHost: tursoHost || null,
    hasTursoToken: Boolean(rawTursoToken),
    hasBetterAuthSecret: Boolean(process.env.BETTER_AUTH_SECRET && process.env.BETTER_AUTH_SECRET.trim().length >= 32),
    s3Configured: isS3Configured()
  }

  try {
    const db = await getDb()
    const tables = await db.all<{ name: string }>(
      'SELECT name FROM sqlite_master WHERE type = \'table\' AND name NOT LIKE \'sqlite_%\' ORDER BY name'
    )

    if (!session?.user) {
      return { status: 'ok', app: 'glog', timestamp: new Date().toISOString() }
    }

    return {
      status: 'ok',
      app: 'glog',
      runtime: isVercelEnvironment() ? 'vercel' : 'node',
      dbProvider: db.provider,
      dbTarget: db.dbTargetLabel,
      s3Configured: envCheck.s3Configured,
      tablesCount: tables.length,
      tables: tables.map(t => t.name),
      envCheck,
      timestamp: new Date().toISOString()
    }
  } catch (err: unknown) {
    const errObj = err as { code?: string, message?: string }
    setResponseStatus(event, 503)
    if (!session?.user) {
      return { status: 'error', app: 'glog', timestamp: new Date().toISOString() }
    }
    return {
      status: 'error',
      app: 'glog',
      runtime: isVercelEnvironment() ? 'vercel' : 'node',
      envCheck,
      errorCode: errObj?.code || null,
      errorMessage: getErrorMessage(err, String(err)),
      timestamp: new Date().toISOString()
    }
  }
})

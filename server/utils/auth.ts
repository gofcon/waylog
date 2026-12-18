import { createHash } from 'node:crypto'
import { betterAuth } from 'better-auth'
import { organization } from 'better-auth/plugins'
import { LibsqlDialect } from '@libsql/kysely-libsql'
import { getDb, getRawLibsqlClient, isVercelEnvironment } from './db'
import { ensureUserDefaultOrganization } from './organization'

function resolveAuthSecret(): string {
  const envSecret = process.env.BETTER_AUTH_SECRET?.trim()
  if (envSecret && envSecret.length >= 32) {
    return envSecret
  }

  if (isVercelEnvironment()) {
    // Vercel에서는 반드시 BETTER_AUTH_SECRET(32자 이상) 설정 권장; 미설정 시 결정적 해시 폴백으로 크래시 방지
    const fallbackSeed = process.env.TURSO_AUTH_TOKEN || process.env.VERCEL_PROJECT_ID || 'waylog-vercel-fallback'
    console.warn('[Auth] BETTER_AUTH_SECRET 환경변수가 32자 미만입니다. 운영 배포 전 반드시 설정하세요.')
    return createHash('sha256').update(`waylog-auth:${fallbackSeed}`).digest('hex')
  }

  // 로컬 개발 환경에서 .env 미설정 시 프로세스 재시작 후에도 세션이 유지되는 결정적 개발용 시크릿
  return createHash('sha256')
    .update(`waylog-local-dev:${process.cwd()}`)
    .digest('hex')
}

function resolveBaseUrl(): string {
  if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL?.trim()) {
    return `https://${process.env.VERCEL_URL.trim()}`
  }
  if (process.env.BETTER_AUTH_URL?.trim()) {
    return process.env.BETTER_AUTH_URL.trim().replace(/\/+$/, '')
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
  }
  if (process.env.VERCEL_URL?.trim()) {
    return `https://${process.env.VERCEL_URL.trim()}`
  }
  return 'http://localhost:3000'
}

function resolveTrustedOrigins(): string[] {
  const origins = new Set<string>(['http://localhost:3000', 'http://127.0.0.1:3000'])
  const candidates = [
    process.env.BETTER_AUTH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : ''
  ]
  for (const c of candidates) {
    if (!c) continue
    try {
      origins.add(new URL(c.trim()).origin)
    } catch { /* ignore */ }
  }
  if (process.env.VERCEL_ENV === 'preview') {
    origins.add('https://*.vercel.app')
  }
  return Array.from(origins)
}

const socialProviders: { google?: { clientId: string, clientSecret: string, prompt: 'select_account' } } = {}
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    // 로그아웃 후 다시 로그인할 때 브라우저에 남은 Google 계정으로 바로 들어가지 않고 계정 선택 화면을 띄움
    prompt: 'select_account'
  }
}

function createAuthInstance() {
  const client = getRawLibsqlClient()
  const dialect = new LibsqlDialect({ client } as unknown as ConstructorParameters<typeof LibsqlDialect>[0])

  return betterAuth({
    database: {
      dialect,
      type: 'sqlite'
    },
    baseURL: resolveBaseUrl(),
    trustedOrigins: resolveTrustedOrigins(),
    secret: resolveAuthSecret(),
    emailAndPassword: {
      enabled: true
    },
    socialProviders: Object.keys(socialProviders).length > 0 ? socialProviders : undefined,
    user: {
      additionalFields: {
        admin_yn: {
          type: 'string',
          required: false,
          defaultValue: 'N',
          input: false
        },
        // 개인 색 (HEX). 설정 > 화면에서 바꿈 (PUT /api/user/color), 세션으로 화면에 전달
        color: {
          type: 'string',
          required: false,
          input: false
        }
      }
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            try {
              await ensureUserDefaultOrganization({
                id: user.id,
                name: user.name,
                email: user.email
              })
            } catch (err) {
              console.warn('[Auth] 기본 개인 조직 자동 생성 실패:', err)
            }
          }
        }
      },
      session: {
        create: {
          before: async (session) => {
            const currentActiveOrgId = (session as { activeOrganizationId?: string | null }).activeOrganizationId
            if (currentActiveOrgId) {
              return { data: session }
            }
            try {
              const db = await getDb()
              const userRow = await db.get<{ id: string, name?: string | null, email?: string | null }>(
                'SELECT id, name, email FROM user WHERE id = ?',
                [session.userId]
              )
              if (userRow) {
                const activeOrganizationId = await ensureUserDefaultOrganization(userRow)
                return {
                  data: {
                    ...session,
                    activeOrganizationId
                  }
                }
              }
            } catch (err) {
              console.warn('[Auth] 세션 기본 활성 조직 설정 실패:', err)
            }
            return { data: session }
          }
        }
      }
    },
    plugins: [
      organization({
        organizationLimit: 3
      })
    ]
  })
}

type AuthInstance = ReturnType<typeof createAuthInstance>
let authInstance: AuthInstance | null = null

export function getAuth(): AuthInstance {
  if (!authInstance) {
    authInstance = createAuthInstance()
  }
  return authInstance
}

export const auth = {
  get api() {
    return getAuth().api
  },
  handler(request: Request) {
    return getAuth().handler(request)
  }
}

import { timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import { auth } from './auth'
import { getDb } from './db'
import { apiError } from './apiError'

/**
 * 상수 시간 문자열 비교 (타이밍 공격 방지)
 */
export function timingSafeTokenEqual(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export type AuthSession = Awaited<ReturnType<typeof auth.api.getSession>>

declare module 'h3' {
  interface H3EventContext {
    /** server/middleware/auth.ts 가 검증한 세션 (요청당 1회 조회 캐시) */
    authSession?: NonNullable<AuthSession>
  }
}

/**
 * 현재 요청의 세션 조회 (미로그인 시 null)
 */
export async function getOptionalSession(event: H3Event): Promise<AuthSession> {
  if (event.context.authSession) return event.context.authSession
  // 스키마 초기화(컬럼 추가)가 끝난 뒤에 세션 조회: better-auth 는 스키마 검사 실패를 프로세스가 끝날 때까지 기억하므로
  // 새 컬럼(예: user.color)이 생기기 전에 검사하면 재시작 전까지 로그인이 막힘
  await getDb()
  try {
    return await auth.api.getSession({ headers: event.headers })
  } catch {
    return null
  }
}

/**
 * 인증 필수 엔드포인트용 세션 검증 (미들웨어에서 검증된 세션이 있으면 재사용)
 */
export async function requireAuthSession(event: H3Event): Promise<NonNullable<AuthSession>> {
  const session = await getOptionalSession(event)
  if (!session?.user) {
    throw apiError(401, 'UNAUTHORIZED', '로그인이 필요합니다.')
  }
  event.context.authSession = session
  return session
}

/**
 * 조직 내 소유자/관리자 여부 확인
 */
export async function isOrgAdminOrOwner(userId: string, organizationId?: string | null): Promise<boolean> {
  if (!userId || !organizationId) return false
  const db = await getDb()
  const row = await db.get<{ role?: string }>(
    'SELECT role FROM member WHERE organizationId = ? AND userId = ?',
    [organizationId, userId]
  )
  return row?.role === 'owner' || row?.role === 'admin'
}

export const SYSTEM_FALLBACK_USER_ID = 'system'

/**
 * location_cache(lc) LEFT JOIN user(u) 조인 시 시스템 공용(admin 소유) 행 판별 SQL 조건
 */
export const SYSTEM_LOCATION_SQL_EXPR
  = '(UPPER(COALESCE(u.admin_yn, \'N\')) = \'Y\' OR lc.user_id = \'system\' OR lc.user_id IS NULL OR TRIM(lc.user_id) = \'\')'

/**
 * 대표 관리자 user.id 조회 (location_cache.user_id에 NULL을 두지 않기 위해 사용)
 * - user.admin_yn = 'Y' 인 최초 관리자 반환, 등록된 사용자가 아직 없을 때만 'system' 폴백
 */
export async function getPrimaryAdminUserId(dbArg?: Awaited<ReturnType<typeof getDb>>): Promise<string> {
  const db = dbArg || (await getDb())
  const row = await db.get<{ id: string }>(
    'SELECT id FROM user WHERE UPPER(COALESCE(admin_yn, \'N\')) = \'Y\' ORDER BY createdAt ASC LIMIT 1'
  )
  return row?.id || SYSTEM_FALLBACK_USER_ID
}

/**
 * 저장된 위치(시스템 공용 vs 개인 커스텀) 권한 판별 (user.admin_yn 기준)
 * - user.admin_yn === 'Y' → 관리자(시스템 공용 관리), 'N' → 일반 사용자(개인 커스텀 우선 적용)
 * - 비로그인 요청은 401 (비로그인 시 대표 관리자로 동작하던 폴백은 제거됨)
 */
export async function resolveLocationActor(event: H3Event): Promise<{
  userId: string
  activeOrgId: string | null
  isAdmin: boolean
  adminYn: 'Y' | 'N'
  isAuthenticated: true
}> {
  const session = await requireAuthSession(event)
  const sessionUserId = session.user.id
  let activeOrgId: string | null = session.session.activeOrganizationId || null
  const db = await getDb()

  if (!activeOrgId) {
    const memberOrg = await db.get<{ organizationId?: string | null }>(
      'SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt ASC LIMIT 1',
      [sessionUserId]
    )
    activeOrgId = memberOrg?.organizationId || null
  }

  const userRow = await db.get<{ admin_yn?: string }>('SELECT admin_yn FROM user WHERE id = ?', [sessionUserId])
  const adminYn: 'Y' | 'N' = (userRow?.admin_yn || 'N').toUpperCase() === 'Y' ? 'Y' : 'N'

  return {
    userId: sessionUserId,
    activeOrgId,
    isAdmin: adminYn === 'Y',
    adminYn,
    isAuthenticated: true
  }
}

/**
 * 설정 API에서 수정 허용하는 키 화이트리스트
 */
export const ALLOWED_SETTING_KEYS = new Set<string>([
  'owntracks_shared_token_enabled',
  'chrome_path',
  'chrome_enabled',
  'timeline_enabled',
  'timeline_storage_key',
  'kakao_api_key',
  'expense_webhook_token',
  'owntracks_ingest_token',
  'relay_url',
  'relay_token',
  'photo_library_paths',
  'whatsapp_verify_token',
  'whatsapp_app_secret',
  'whatsapp_access_token',
  'whatsapp_allowed_numbers',
  'whatsapp_user_map',
  'whatsapp_business_number',
  'telegram_bot_token',
  'telegram_bot_username',
  'telegram_webhook_secret'
])

/**
 * 시스템 관리자(admin_yn = 'Y')만 수정 가능한 전역 인프라 설정 키
 */
export const ADMIN_ONLY_SETTING_KEYS = new Set<string>([
  'owntracks_shared_token_enabled',
  'expense_webhook_token',
  'owntracks_ingest_token',
  'relay_url',
  'relay_token',
  'whatsapp_verify_token',
  'whatsapp_app_secret',
  'whatsapp_access_token',
  'whatsapp_allowed_numbers',
  'whatsapp_user_map',
  'whatsapp_business_number',
  'telegram_bot_token',
  'telegram_bot_username',
  'telegram_webhook_secret'
])

/**
 * 일반 사용자에게 평문 조회를 차단해야 하는 관리자 전용 설정 키
 */
export const ADMIN_ONLY_READ_SETTING_KEYS = new Set<string>([
  'expense_webhook_token',
  // 공용 OwnTracks 수신 토큰: 아는 사람은 누구로든 좌표를 보낼 수 있어 관리자만 조회 (일반 사용자는 기기별 토큰 사용)
  'owntracks_ingest_token',
  'whatsapp_verify_token',
  'whatsapp_allowed_numbers',
  'whatsapp_user_map',
  'telegram_webhook_secret'
])

/**
 * 외부로 절대 노출/수정되면 안 되는 내부 전용 키
 */
export const INTERNAL_ONLY_SETTING_KEYS = new Set<string>([
  'internal_auth_secret'
])

/**
 * UI로 평문 반환을 피해야 하는 민감 설정 키
 */
export const MASKED_SETTING_KEYS = new Set<string>([
  'kakao_api_key',
  'relay_token',
  'whatsapp_app_secret',
  'whatsapp_access_token',
  'telegram_bot_token'
])

export const SECRET_MASK_PLACEHOLDER = '••••••••'

/**
 * 외부 지도 링크 가져오기(import-places) SSRF 방지용 호스트 화이트리스트 검증
 */
const ALLOWED_MAP_HOST_PATTERNS = [
  /^naver\.me$/i,
  /^(?:[a-z0-9-]+\.)*naver\.com$/i,
  /^goo\.gl$/i,
  /^maps\.app\.goo\.gl$/i,
  /^(?:[a-z0-9-]+\.)*google\.com$/i
]

export function extractMapUrlFromText(rawInput: string): string {
  const trimmed = String(rawInput || '').trim()
  if (!trimmed) return ''

  // 네이버 지도 / 구글 지도 앱의 "공유 -> 복사" 문구(예: "[네이버지도]\n제주도\nhttps://naver.me/...")에서 URL만 추출
  const httpMatch = trimmed.match(/https?:\/\/[^\s<>"'\]})]+/i)
  if (httpMatch) {
    return httpMatch[0].replace(/[.,;:!?)\]]+$/, '')
  }

  // 프로토콜 없이 도메인만 붙여넣은 경우 (예: naver.me/F6QZ72Bl)
  const bareDomainMatch = trimmed.match(
    /(?:naver\.me|(?:[a-z0-9-]+\.)*naver\.com|maps\.app\.goo\.gl|goo\.gl|(?:[a-z0-9-]+\.)*google\.com)\/[^\s<>"'\]})]+/i
  )
  if (bareDomainMatch) {
    return 'https://' + bareDomainMatch[0].replace(/[.,;:!?)\]]+$/, '')
  }

  return trimmed
}

export function validateExternalMapUrl(rawUrl: string): URL {
  let normalized = extractMapUrlFromText(rawUrl)
  if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
    normalized = 'https://' + normalized
  }

  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: '올바르지 않은 URL 형식입니다.'
    })
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw createError({
      statusCode: 400,
      statusMessage: 'HTTP/HTTPS URL만 허용됩니다.'
    })
  }

  if (parsed.username || parsed.password) {
    throw createError({
      statusCode: 400,
      statusMessage: '자격 증명이 포함된 URL은 허용되지 않습니다.'
    })
  }

  const host = parsed.hostname.toLowerCase()
  const isAllowed = ALLOWED_MAP_HOST_PATTERNS.some(pattern => pattern.test(host))
  if (!isAllowed) {
    throw createError({
      statusCode: 400,
      statusMessage: '허용되지 않은 도메인입니다. 네이버 지도 또는 구글 지도 링크만 지원합니다.'
    })
  }

  // 외부 요청은 기본적으로 HTTPS 강제
  parsed.protocol = 'https:'
  return parsed
}

/**
 * OCI 중계 서버 URL 기본 검증 (잘못된 스킴 차단)
 */
export function normalizeRelayUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 OCI 중계기 URL 형식이 아닙니다.'
    })
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw createError({
      statusCode: 400,
      statusMessage: '중계기 주소는 http:// 또는 https:// 프로토콜이어야 합니다.'
    })
  }
  return parsed.toString().replace(/\/+$/, '')
}

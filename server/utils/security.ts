import { timingSafeEqual } from 'node:crypto';
import type { H3Event } from 'h3';
import { auth } from './auth';
import { getDb } from './db';

/**
 * 상수 시간 문자열 비교 (타이밍 공격 방지)
 */
export function timingSafeTokenEqual(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * 현재 요청의 세션 조회 (미로그인 시 null)
 */
export async function getOptionalSession(event: H3Event): Promise<any | null> {
  try {
    return await auth.api.getSession({ headers: event.headers });
  } catch {
    return null;
  }
}

/**
 * 인증 필수 엔드포인트용 세션 검증
 */
export async function requireAuthSession(event: H3Event): Promise<any> {
  const session = await getOptionalSession(event);
  if (!session?.user) {
    throw createError({
      statusCode: 401,
      statusMessage: '로그인이 필요합니다.'
    });
  }
  return session;
}

/**
 * 조직 내 소유자/관리자 여부 확인
 */
export async function isOrgAdminOrOwner(userId: string, organizationId?: string | null): Promise<boolean> {
  if (!userId || !organizationId) return false;
  const db = await getDb();
  const row = await db.get<{ role?: string }>(
    'SELECT role FROM member WHERE organizationId = ? AND userId = ?',
    [organizationId, userId]
  );
  return row?.role === 'owner' || row?.role === 'admin';
}

/**
 * 저장된 위치(시스템 공용 vs 개인 커스텀) 권한 판별
 * - 비로그인(단일 로컬 모드): isAdmin = true, userId = null
 * - 활성 조직이 있으면 해당 조직의 owner/admin 여부
 * - 조직 미소속 상태면 어느 조직의 owner/admin이거나 최초 가입자(단독 사용자)인 경우 isAdmin = true
 */
export async function resolveLocationActor(event: H3Event): Promise<{
  userId: string | null;
  activeOrgId: string | null;
  isAdmin: boolean;
}> {
  const session = await getOptionalSession(event);
  const userId: string | null = session?.user?.id || null;
  const activeOrgId: string | null = session?.session?.activeOrganizationId || null;

  if (!userId) {
    return { userId: null, activeOrgId: null, isAdmin: true };
  }

  if (activeOrgId) {
    const admin = await isOrgAdminOrOwner(userId, activeOrgId);
    return { userId, activeOrgId, isAdmin: admin };
  }

  const db = await getDb();
  const anyAdminRole = await db.get<{ id: string }>(
    "SELECT id FROM member WHERE userId = ? AND role IN ('owner', 'admin') LIMIT 1",
    [userId]
  );
  if (anyAdminRole) {
    return { userId, activeOrgId: null, isAdmin: true };
  }

  const anyMember = await db.get<{ id: string }>('SELECT id FROM member WHERE userId = ? LIMIT 1', [userId]);
  if (anyMember) {
    return { userId, activeOrgId: null, isAdmin: false };
  }

  const firstUser = await db.get<{ id: string }>('SELECT id FROM user ORDER BY createdAt ASC LIMIT 1');
  return {
    userId,
    activeOrgId: null,
    isAdmin: !firstUser || firstUser.id === userId
  };
}

/**
 * 설정 API에서 수정 허용하는 키 화이트리스트
 */
export const ALLOWED_SETTING_KEYS = new Set<string>([
  'chrome_path',
  'chrome_enabled',
  'timeline_enabled',
  'kakao_api_key',
  'expense_webhook_token',
  'owntracks_ingest_token',
  'activity_color',
  'relay_url',
  'relay_token',
  'photo_library_paths'
]);

/**
 * 외부로 절대 노출/수정되면 안 되는 내부 전용 키
 */
export const INTERNAL_ONLY_SETTING_KEYS = new Set<string>([
  'internal_auth_secret'
]);

/**
 * UI로 평문 반환을 피해야 하는 민감 설정 키
 */
export const MASKED_SETTING_KEYS = new Set<string>([
  'kakao_api_key',
  'relay_token'
]);

export const SECRET_MASK_PLACEHOLDER = '••••••••';

/**
 * 외부 지도 링크 가져오기(import-places) SSRF 방지용 호스트 화이트리스트 검증
 */
const ALLOWED_MAP_HOST_PATTERNS = [
  /^naver\.me$/i,
  /^(?:[a-z0-9-]+\.)*naver\.com$/i,
  /^goo\.gl$/i,
  /^maps\.app\.goo\.gl$/i,
  /^(?:[a-z0-9-]+\.)*google\.com$/i
];

export function extractMapUrlFromText(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';

  // 네이버 지도 / 구글 지도 앱의 "공유 -> 복사" 문구(예: "[네이버지도]\n제주도\nhttps://naver.me/...")에서 URL만 추출
  const httpMatch = trimmed.match(/https?:\/\/[^\s<>"'\]})]+/i);
  if (httpMatch) {
    return httpMatch[0].replace(/[.,;:!?)\]]+$/, '');
  }

  // 프로토콜 없이 도메인만 붙여넣은 경우 (예: naver.me/F6QZ72Bl)
  const bareDomainMatch = trimmed.match(
    /(?:naver\.me|(?:[a-z0-9-]+\.)*naver\.com|maps\.app\.goo\.gl|goo\.gl|(?:[a-z0-9-]+\.)*google\.com)\/[^\s<>"'\]})]+/i
  );
  if (bareDomainMatch) {
    return 'https://' + bareDomainMatch[0].replace(/[.,;:!?)\]]+$/, '');
  }

  return trimmed;
}

export function validateExternalMapUrl(rawUrl: string): URL {
  let normalized = extractMapUrlFromText(rawUrl);
  if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
    normalized = 'https://' + normalized;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: '올바르지 않은 URL 형식입니다.'
    });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw createError({
      statusCode: 400,
      statusMessage: 'HTTP/HTTPS URL만 허용됩니다.'
    });
  }

  if (parsed.username || parsed.password) {
    throw createError({
      statusCode: 400,
      statusMessage: '자격 증명이 포함된 URL은 허용되지 않습니다.'
    });
  }

  const host = parsed.hostname.toLowerCase();
  const isAllowed = ALLOWED_MAP_HOST_PATTERNS.some((pattern) => pattern.test(host));
  if (!isAllowed) {
    throw createError({
      statusCode: 400,
      statusMessage: '허용되지 않은 도메인입니다. 네이버 지도 또는 구글 지도 링크만 지원합니다.'
    });
  }

  // 외부 요청은 기본적으로 HTTPS 강제
  parsed.protocol = 'https:';
  return parsed;
}

/**
 * OCI 중계 서버 URL 기본 검증 (잘못된 스킴 차단)
 */
export function normalizeRelayUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 OCI 중계기 URL 형식이 아닙니다.'
    });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw createError({
      statusCode: 400,
      statusMessage: '중계기 주소는 http:// 또는 https:// 프로토콜이어야 합니다.'
    });
  }
  return parsed.toString().replace(/\/+$/, '');
}

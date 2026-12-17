/**
 * 세션 없이 호출할 수 있는 API 목록 (server/middleware/auth.ts 에서 사용)
 * - 공개: Better Auth 엔드포인트, 헬스체크(Tauri 기동 확인용, 비로그인 시 상태만 반환), Nuxt 내부 API(/api/_nuxt_icon 등)
 * - 자체 검증 웹훅: 핸들러가 개인 토큰·서명으로 직접 인증하므로 세션 검사를 건너뜀
 * 새 웹훅을 추가할 때는 핸들러에서 토큰/서명을 반드시 검증한 뒤 여기에 등록한다.
 */
const PUBLIC_API_PREFIXES = ['/api/auth/', '/api/_']

const PUBLIC_API_ROUTES: Record<string, readonly string[]> = {
  '/api/health': ['GET'],
  '/api/owntracks/push': ['POST'],
  '/api/sync/expense': ['POST'],
  '/api/sync/photo': ['POST'],
  '/api/sync/telegram': ['POST'],
  // Automate 등 외부 스크립트용 — resolveTimelineSyncActor 가 세션 또는 보안 토큰을 검증
  '/api/sync/timeline-storage': ['POST'],
  '/api/sync/timeline-storage-presign': ['GET'],
  '/api/sync/whatsapp': ['GET', 'POST']
}

export function isPublicApiRoute(pathname: string, method: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (path.split('/').some(segment => segment === '..' || segment === '.')) return false
  if (PUBLIC_API_PREFIXES.some(prefix => path.startsWith(prefix))) return true
  return PUBLIC_API_ROUTES[path]?.includes(method.toUpperCase()) ?? false
}

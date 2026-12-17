import { isPublicApiRoute } from '../utils/apiAccess'
import { requireAuthSession } from '../utils/security'

/**
 * /api/** 전역 인증
 * - 공개 API·자체 토큰 검증 웹훅(isPublicApiRoute)을 제외한 모든 API는 로그인 세션 필수 (없으면 401)
 * - 검증된 세션은 event.context.authSession 에 캐시되어 핸들러의 requireAuthSession()이 재사용
 */
export default defineEventHandler(async (event) => {
  const { pathname } = getRequestURL(event)
  if (!pathname.startsWith('/api/')) return
  if (event.method === 'OPTIONS') return
  if (isPublicApiRoute(pathname, event.method)) return

  await requireAuthSession(event)
})

/**
 * 세션 없이 호출할 수 있는 API (app.config.ts 의 auth.publicApiRoutes, nuxtbase 서버 미들웨어가 검사)
 * - /api/auth/** 와 /api/_* 는 layer 가 항상 공개
 * - 자체 검증 웹훅: 핸들러가 개인 토큰·서명으로 직접 인증하므로 세션 검사를 건너뜀
 * 새 웹훅을 추가할 때는 핸들러에서 토큰/서명을 반드시 검증한 뒤 여기에 등록한다.
 */
export const PUBLIC_API_ROUTES: { path: string, methods: string[] }[] = [
  // Tauri 기동 확인용 (비로그인 시 상태만 반환)
  { path: '/api/health', methods: ['GET'] },
  // 데이터 내보내기 API — resolveExportUser 가 내보내기 API 키(또는 세션)를 검증
  { path: '/api/export', methods: ['GET'] },
  { path: '/api/export/locations', methods: ['GET'] },
  { path: '/api/hooks/sync', methods: ['POST'] },
  // AI 연결(MCP) — 핸들러가 API 키를 검증 (세션은 받지 않음). GET 은 405 로 답하려고 열어 둠
  { path: '/api/mcp', methods: ['GET', 'POST'] },
  { path: '/api/owntracks/push', methods: ['POST'] },
  // Automate 등 외부 스크립트용 — resolveTimelineSyncActor 가 세션 또는 보안 토큰을 검증
  { path: '/api/sync/timeline-storage', methods: ['POST'] }
]

/**
 * 지도 배경 설정 (로그인 필요 — nuxtbase 서버 미들웨어가 세션을 검사)
 * - VWorld 키는 타일 주소에 들어가 브라우저에 보인다. 공개 설정(runtimeConfig.public)에 넣으면
 *   로그인 화면에서도 보이므로, 로그인한 사용자에게만 여기서 준다
 */
export default defineEventHandler((event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')
  return { vworldKey: process.env.VWORLD_API_KEY?.trim() || '' }
})

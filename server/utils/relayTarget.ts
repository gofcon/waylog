/**
 * 중계기 접속 대상 결정 (순수 함수, 테스트 대상)
 * - 저장된 중계기 토큰은 저장된(또는 환경변수) 중계기 주소로만 보낸다.
 *   요청 본문에 다른 주소를 넣고 토큰을 비우면 저장된 토큰이 임의 서버로 새어 나갈 수 있기 때문.
 * - URL 은 호출 전에 normalizeRelayUrl 로 정규화해서 넘긴다.
 */
export interface RelayTargetInput {
  requestUrl: string
  requestToken: string
  storedUrl: string
  storedToken: string
}

export function resolveRelayTarget(input: RelayTargetInput): { url: string, token: string } {
  const url = input.requestUrl || input.storedUrl
  if (input.requestToken) return { url, token: input.requestToken }
  const sameServer = !input.requestUrl || input.requestUrl === input.storedUrl
  return { url, token: sameServer ? input.storedToken : '' }
}

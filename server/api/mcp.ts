import { handleMcpBody } from '#shared/utils/mcpProtocol'
import { getDb } from '../utils/db'
import { findExportKeyUser } from '../utils/exportKey'
import { createGDiaryMcpServer } from '../utils/mcpTools'

/**
 * AI 연결용 MCP 서버 (Streamable HTTP, 세션 없이 JSON 응답)
 * - 인증: Authorization: Bearer <API 키> (설정 > 데이터 내보내기 API 의 키). 로그인 세션은 받지 않음
 * - 도구는 모두 읽기 전용, 키 주인 본인 데이터만
 * - GET(SSE 스트림) · DELETE(세션 종료)는 쓰지 않으므로 405
 */
export default defineEventHandler(async (event) => {
  const method = event.method
  if (method !== 'POST') {
    setHeader(event, 'Allow', 'POST')
    setResponseStatus(event, 405)
    return { error: 'Method Not Allowed. MCP clients send JSON-RPC with POST.' }
  }

  const db = await getDb()
  const userId = await findExportKeyUser(event, db).catch(() => null)
  if (!userId) {
    setHeader(event, 'WWW-Authenticate', 'Bearer realm="gdiary", error="invalid_token"')
    setResponseStatus(event, 401)
    return { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'API key required: Authorization: Bearer gdiary_ex_...' } }
  }

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    setResponseStatus(event, 400)
    return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }
  }

  const response = await handleMcpBody(body, createGDiaryMcpServer({ db, userId }))
  setHeader(event, 'Cache-Control', 'no-store')
  if (response === null) {
    setResponseStatus(event, 202)
    return ''
  }
  setHeader(event, 'Content-Type', 'application/json')
  return response
})

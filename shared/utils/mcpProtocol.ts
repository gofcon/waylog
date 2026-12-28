/**
 * MCP (Model Context Protocol) JSON-RPC 처리 — Streamable HTTP 의 POST 한 번 = 메시지 하나(또는 배열)
 * - 세션 · SSE 없이 바로 JSON 으로 답함 (Vercel 서버리스에 맞춤, 규격상 허용되는 방식)
 * - 도구 실행은 호출하는 쪽(callTool)에 맡김. 여기서는 규격만 다룸 (서버 · 테스트가 같이 씀)
 */

export const MCP_SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const
export const MCP_DEFAULT_VERSION = '2025-06-18'

export const JSONRPC_ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603
} as const

export interface McpToolInfo {
  name: string
  title?: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: Record<string, unknown>
}

export type McpContent
  = | { type: 'text', text: string }
    | { type: 'image', data: string, mimeType: string }

export interface McpToolResult {
  content: McpContent[]
  isError?: boolean
}

export interface McpServerDef {
  name: string
  version: string
  instructions?: string
  tools: McpToolInfo[]
  callTool: (name: string, args: Record<string, unknown>) => Promise<McpToolResult>
}

type JsonRpcId = string | number | null

export interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: JsonRpcId
  result?: unknown
  error?: { code: number, message: string, data?: unknown }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const errorResponse = (id: JsonRpcId, code: number, message: string): JsonRpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } })

/** 도구 안에서 사용자 입력 잘못을 알릴 때 (모델에게 isError 결과로 돌려줌) */
export class McpToolError extends Error {}

export function toolText(value: unknown): McpToolResult {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }] }
}

/** 메시지 하나 처리. 알림(id 없음)이면 null */
export async function handleMcpMessage(message: unknown, server: McpServerDef): Promise<JsonRpcResponse | null> {
  if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    const id = isObject(message) && (typeof message.id === 'string' || typeof message.id === 'number') ? message.id : null
    // 응답 메시지(result/error)가 들어오면 무시 — 이 서버는 클라이언트에게 요청을 보내지 않음
    if (isObject(message) && ('result' in message || 'error' in message)) return null
    return errorResponse(id, JSONRPC_ERRORS.invalidRequest, 'Invalid Request')
  }
  const isNotification = !('id' in message)
  const id = (typeof message.id === 'string' || typeof message.id === 'number') ? message.id : null
  const params = isObject(message.params) ? message.params : {}

  if (isNotification) return null

  switch (message.method) {
    case 'initialize': {
      const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : ''
      const protocolVersion = (MCP_SUPPORTED_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_DEFAULT_VERSION
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: server.name, version: server.version },
          ...(server.instructions ? { instructions: server.instructions } : {})
        }
      }
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} }
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: server.tools } }
    case 'tools/call': {
      const name = typeof params.name === 'string' ? params.name : ''
      if (!server.tools.some(t => t.name === name)) {
        return errorResponse(id, JSONRPC_ERRORS.invalidParams, `Unknown tool: ${name}`)
      }
      const args = isObject(params.arguments) ? params.arguments : {}
      try {
        return { jsonrpc: '2.0', id, result: await server.callTool(name, args) }
      } catch (err) {
        // 도구 실패는 모델이 읽고 고칠 수 있게 결과(isError)로 돌려줌
        const text = err instanceof Error ? err.message : String(err)
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }], isError: true } }
      }
    }
    case 'resources/list':
      return { jsonrpc: '2.0', id, result: { resources: [] } }
    case 'prompts/list':
      return { jsonrpc: '2.0', id, result: { prompts: [] } }
    default:
      return errorResponse(id, JSONRPC_ERRORS.methodNotFound, `Method not found: ${message.method}`)
  }
}

/** POST 본문 전체 처리 (배열이면 하나씩). 돌려줄 응답이 없으면 null → HTTP 202 */
export async function handleMcpBody(body: unknown, server: McpServerDef): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
  if (body === undefined || body === null || body === '') {
    return errorResponse(null, JSONRPC_ERRORS.parse, 'Parse error')
  }
  if (Array.isArray(body)) {
    if (!body.length) return errorResponse(null, JSONRPC_ERRORS.invalidRequest, 'Invalid Request')
    const out: JsonRpcResponse[] = []
    for (const message of body) {
      const res = await handleMcpMessage(message, server)
      if (res) out.push(res)
    }
    return out.length ? out : null
  }
  return handleMcpMessage(body, server)
}

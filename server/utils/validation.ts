import type { H3Event } from 'h3'
import type { z } from 'zod'
import { apiError } from './apiError'

/** 검증 실패: 400, 첫 번째 오류를 메시지로, 전체 목록은 data.issues */
function throwInvalid(error: z.ZodError): never {
  const issues = error.issues.map(i => ({ path: i.path.join('.'), message: i.message }))
  const first = issues[0]
  const message = first?.message || '형식이 올바르지 않습니다.'
  const err = apiError(400, 'INVALID_INPUT', `입력값 오류${first?.path ? ` (${first.path})` : ''}: ${message}`, {
    field: first?.path || '-',
    message
  })
  ;(err.data as Record<string, unknown>).issues = issues
  throw err
}

/** 쿼리 문자열을 zod 스키마로 검증 (실패 시 400) */
export function getQueryWith<T extends z.ZodType>(event: H3Event, schema: T): z.output<T> {
  const result = schema.safeParse(getQuery(event))
  if (!result.success) throwInvalid(result.error)
  return result.data
}

/**
 * 요청 본문을 zod 스키마로 검증 (실패 시 400, 첫 번째 오류를 메시지로, 전체 목록은 data.issues)
 * - 스키마는 shared/schemas/* 에 두어 클라이언트 폼과 공유
 */
export async function readBodyWith<T extends z.ZodType>(event: H3Event, schema: T): Promise<z.output<T>> {
  const body = await readBody(event).catch(() => undefined)
  const result = schema.safeParse(body ?? {})
  if (!result.success) throwInvalid(result.error)
  return result.data
}

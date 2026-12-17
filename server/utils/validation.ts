import type { H3Event } from 'h3'
import type { z } from 'zod'

/**
 * 요청 본문을 zod 스키마로 검증 (실패 시 400, 첫 번째 오류를 메시지로, 전체 목록은 data.issues)
 * - 스키마는 shared/schemas/* 에 두어 클라이언트 폼과 공유
 */
export async function readBodyWith<T extends z.ZodType>(event: H3Event, schema: T): Promise<z.output<T>> {
  const body = await readBody(event).catch(() => undefined)
  const result = schema.safeParse(body ?? {})
  if (!result.success) {
    const issues = result.error.issues.map(i => ({ path: i.path.join('.'), message: i.message }))
    const first = issues[0]
    throw createError({
      statusCode: 400,
      statusMessage: `입력값 오류${first?.path ? ` (${first.path})` : ''}: ${first?.message || '형식이 올바르지 않습니다.'}`,
      data: { code: 'INVALID_INPUT', issues }
    })
  }
  return result.data
}

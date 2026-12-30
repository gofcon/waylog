import { getDb } from '../../utils/db'
import { syncTraceFromStorage } from '../../utils/traceSync'
import { readBodyWith } from '../../utils/validation'
import { syncTraceBodySchema } from '#shared/schemas/events'

/** 앱(GTrace)이 정리한 하루 동선과 거기 붙은 메시지 · 사진 연결 가져오기. 오래 걸리면 나머지는 remainingFiles 로 알림 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBodyWith(event, syncTraceBodySchema)
  return syncTraceFromStorage(await getDb(), session.user.id, { date: body.date || undefined })
})

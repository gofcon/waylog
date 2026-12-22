import { getDb } from '../../utils/db'
import { ingestExpenseEvent } from '../../utils/expenseIngest'
import { parseExpensePayload } from '../../utils/expenseParser'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { expenseTestSchema } from '#shared/schemas/settings'

export default defineEventHandler(async (event) => {
  const body = await readBodyWith(event, expenseTestSchema)
  const { mode, rawText, notificationTitle, appName } = body

  if (!rawText && !notificationTitle) {
    throw createError({
      statusCode: 400,
      statusMessage: '테스트할 카드/Pay 푸시 알림 원문을 입력해주세요.'
    })
  }

  if (mode === 'preview') {
    const parsed = parseExpensePayload({
      notificationTitle,
      notificationBody: rawText,
      rawText,
      appName,
      timestamp: body.timestamp
    })
    return {
      success: true,
      mode: 'preview',
      parsed
    }
  }

  const [db, actor] = await Promise.all([
    getDb(),
    resolveLocationActor(event)
  ])
  const result = await ingestExpenseEvent(db, {
    notificationTitle,
    notificationBody: rawText,
    rawText,
    appName,
    timestamp: body.timestamp,
    userId: actor.userId
  })

  if (result.skipped) {
    throw createError({
      statusCode: 400,
      statusMessage: '금액을 찾지 못해 결제 내역으로 저장하지 않았습니다.'
    })
  }

  return {
    success: true,
    mode: 'save',
    inserted: result.inserted,
    duplicate: result.duplicate,
    id: result.id,
    parsed: result.parsed,
    matchedLocation: result.matchedLocation?.title || null,
    message: result.duplicate
      ? `${result.parsed.title} (${result.parsed.amount.toLocaleString()}원) 내역은 이미 등록되어 있습니다.`
      : `${result.parsed.title} (${result.parsed.amount.toLocaleString()}원) 결제 내역이 타임라인에 등록되었습니다.${result.matchedLocation ? ` (위치 연결: ${result.matchedLocation.title})` : ''}`
  }
})

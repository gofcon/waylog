import { getDb } from '../../utils/db'
import { ingestExpenseEvent } from '../../utils/expenseIngest'
import { parseExpensePayload } from '../../utils/expenseParser'
import { resolveLocationActor } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const mode = body.mode === 'save' ? 'save' : 'preview'

  const rawText = typeof body.rawText === 'string' ? body.rawText.trim() : ''
  const notificationTitle = typeof body.notificationTitle === 'string' ? body.notificationTitle.trim() : ''
  const appName = typeof body.appName === 'string' ? body.appName.trim() : ''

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
    userId: actor.isAuthenticated ? actor.userId : undefined
  })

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

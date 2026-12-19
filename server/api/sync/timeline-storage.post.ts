import { resolveTimelineSyncActor } from '../../utils/timelineIngest'
import { syncTimelineFromStorage } from '../../utils/timelineStorageSync'

/**
 * S3/R2 오브젝트 스토리지(또는 로컬 PC 지정 경로)에 저장된 Google Timeline JSON 파일을 읽어
 * 지정 기간의 방문/이동 기록을 DB에 동기화합니다.
 * - 웹 UI [저장소에서 동기화] 버튼과 Automate 자동 호출(보안 토큰 인증)을 모두 지원합니다.
 */
export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const actor = await resolveTimelineSyncActor(event, await getDb(), {
    bodyToken: typeof body.token === 'string' ? body.token : undefined,
    bodyUser: typeof body.user === 'string'
      ? body.user
      : (typeof body.email === 'string' ? body.email : (typeof body.userId === 'string' ? body.userId : undefined))
  })
  return syncTimelineFromStorage(actor, body, getQuery(event))
})

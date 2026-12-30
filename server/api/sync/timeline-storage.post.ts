import { syncTimelineFromStorage } from '../../utils/timelineStorageSync'

/** 개인 저장소의 타임라인 폴더(Google Timeline JSON)를 읽어 지정 기간의 방문/이동을 저장. 자동 호출은 /api/hooks/sync */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = (await readBody(event).catch(() => ({}))) || {}
  return syncTimelineFromStorage({ userId: session.user.id }, body, getQuery(event))
})

import { getDb } from '../../utils/db'
import { syncTrackFromStorage } from '../../utils/trackStorageSync'

/** 개인 저장소의 GPS 트랙 폴더(files/track/*.jsonl)를 읽어 위치 좌표 적재 및 타임라인 정제 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = (await readBody<{ date?: string, all?: boolean } | undefined>(event).catch(() => undefined)) || {}
  const db = await getDb()
  return syncTrackFromStorage(db, session.user.id, {
    date: typeof body.date === 'string' && body.date.trim() ? body.date.trim() : undefined,
    all: Boolean(body.all)
  })
})

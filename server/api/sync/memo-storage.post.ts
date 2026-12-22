import { getDb } from '../../utils/db'
import { syncMemosFromStorage } from '../../utils/memoStorageSync'

/** 내 개인 저장소 메모 폴더에서 새 메모 가져오기 (body.all: 이미 읽은 파일도 다시) */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = (await readBody(event).catch(() => ({}))) || {}
  return syncMemosFromStorage(await getDb(), session.user.id, { all: body.all === true })
})

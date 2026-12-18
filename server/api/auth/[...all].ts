import { auth } from '../../utils/auth'
import { getDb } from '../../utils/db'

export default defineEventHandler(async (event) => {
  // 스키마 초기화 뒤에 better-auth 처리 (security.ts getOptionalSession 참고)
  await getDb()
  return auth.handler(toWebRequest(event))
})

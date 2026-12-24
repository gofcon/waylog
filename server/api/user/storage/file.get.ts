import { getDb } from '../../../utils/db'
import { getS3ObjectReadUrl } from '../../../utils/s3Client'
import { requireUserStorage } from '../../../utils/userStorage'

/**
 * 내 개인 저장소의 첨부 파일(예: 메모 폴더 아래 files/...)을 임시 서명 주소로 리다이렉트
 * - 로그인한 본인의 저장소에서 허용된 루트/메모/사진/타임라인 폴더 아래 경로만 열 수 있음
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const query = getQuery(event)
  const rawKey = typeof query.key === 'string' ? query.key.trim().replace(/^\/+/, '') : ''
  if (!rawKey || rawKey.length > 500 || rawKey.includes('..') || rawKey.includes('\\')) {
    throw createError({ statusCode: 400, statusMessage: '유효하지 않은 파일 경로입니다.' })
  }

  const db = await getDb()
  const storage = await requireUserStorage(db, session.user.id)
  const allowedPrefixes = [
    storage.rootFolder,
    ...storage.folderLists.memos,
    ...storage.folderLists.photos,
    ...storage.folderLists.timeline
  ].filter(Boolean)

  if (allowedPrefixes.length > 0 && !allowedPrefixes.some(prefix => rawKey.startsWith(prefix))) {
    throw createError({ statusCode: 403, statusMessage: '허용된 저장소 폴더 밖의 파일은 열 수 없습니다.' })
  }

  const signedUrl = getS3ObjectReadUrl(storage.s3, rawKey, 300)
  return sendRedirect(event, signedUrl, 302)
})

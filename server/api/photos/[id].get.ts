import { requirePhotoAccess, resolveDataScope } from '../../utils/dataScope'
import fs from 'node:fs'
import { getDb, isVercelEnvironment } from '../../utils/db'
import { isPathInsideRoots } from '../../utils/photoFolderScanner'
import { getConfiguredPhotoLibraryRoots, resolvePhotoAbsolutePath } from '../../utils/photoStorage'
import { getS3ObjectReadUrl } from '../../utils/s3Client'
import { getUserStorage } from '../../utils/userStorage'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
    throw createError({ statusCode: 400, statusMessage: '유효하지 않은 사진 ID입니다.' })
  }

  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])
  const photo = await db.get<{
    event_id: string
    file_path: string
    mime_type: string
    original_name: string
    storage_type: string
    external_path?: string | null
    user_id?: string | null
    is_shared?: number | null
  }>(
    `
    SELECT event_id, file_path, mime_type, original_name,
           COALESCE(storage_type, 'local_upload') as storage_type, external_path, user_id, is_shared
    FROM event_photos
    WHERE id = ?
  `,
    [id]
  )

  const row = await requirePhotoAccess(db, scope, photo, 'view')

  if (row.storage_type === 's3' || row.storage_type === 's3_ref') {
    // 사진을 올린 사람의 개인 저장소에서 읽음
    const storage = await getUserStorage(db, row.user_id)
    if (!storage || !row.file_path) {
      throw createError({ statusCode: 404, statusMessage: '이 사진이 있는 개인 저장소가 연결되어 있지 않습니다.' })
    }
    const signedUrl = getS3ObjectReadUrl(storage.s3, row.file_path, 3600)
    return sendRedirect(event, signedUrl, 302)
  }

  if (isVercelEnvironment()) {
    throw createError({
      statusCode: 404,
      statusMessage: '로컬 디스크에 저장된 사진은 클라우드 환경에서 직접 읽을 수 없습니다.'
    })
  }

  let absPath: string | null
  if (row.storage_type === 'external_ref') {
    const allowedRoots = await getConfiguredPhotoLibraryRoots(db)
    if (!row.external_path || !isPathInsideRoots(row.external_path, allowedRoots)) {
      throw createError({
        statusCode: 403,
        statusMessage: '허용된 사진 폴더 경로에 속하지 않는 파일입니다. 환경 설정에서 사진 폴더 경로를 확인해주세요.'
      })
    }
    absPath = row.external_path
  } else {
    absPath = resolvePhotoAbsolutePath(row.file_path)
  }

  if (!absPath || !fs.existsSync(absPath)) {
    throw createError({ statusCode: 404, statusMessage: '사진 파일이 디스크에 존재하지 않습니다.' })
  }

  setResponseHeader(event, 'Content-Type', row.mime_type || 'application/octet-stream')
  setResponseHeader(event, 'Cache-Control', 'private, max-age=86400')
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')

  return fs.readFileSync(absPath)
})

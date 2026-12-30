import { requirePhotoAccess, resolveDataScope } from '../../utils/dataScope'
import { getDb } from '../../utils/db'
import { getS3ObjectReadUrl } from '../../utils/s3Client'
import { getUserStorage } from '../../utils/userStorage'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
    throw createError({ statusCode: 400, statusMessage: '유효하지 않은 사진 ID입니다.' })
  }

  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])
  const photo = await db.get<{
    event_id: string | null
    file_path: string
    mime_type: string
    original_name: string
    storage_type: string
    user_id?: string | null
    is_shared?: number | null
  }>(
    `
    SELECT event_id, file_path, mime_type, original_name,
           COALESCE(storage_type, 's3_ref') as storage_type, user_id, is_shared
    FROM event_photos
    WHERE id = ?
  `,
    [id]
  )

  const row = await requirePhotoAccess(db, scope, photo, 'view')

  if (row.storage_type !== 's3' && row.storage_type !== 's3_ref') {
    throw createError({
      statusCode: 404,
      statusMessage: '개인 저장소에 저장된 사진만 조회할 수 있습니다.'
    })
  }

  // 사진을 올린 사람의 개인 저장소에서 읽음
  const storage = await getUserStorage(db, row.user_id)
  if (!storage || !row.file_path) {
    throw createError({ statusCode: 404, statusMessage: '이 사진이 있는 개인 저장소가 연결되어 있지 않습니다.' })
  }
  const signedUrl = getS3ObjectReadUrl(storage.s3, row.file_path, 3600)
  return sendRedirect(event, signedUrl, 302)
})

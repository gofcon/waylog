import { randomUUID } from 'node:crypto'
import { getDb } from '../../utils/db'
import { getS3Config, presignS3Url } from '../../utils/s3Client'
import { buildPhotoObjectKey, resolveUserS3PhotoPrefix } from '../../utils/photoStorage'
import { resolveLocationActor } from '../../utils/security'
import { getTodayKst } from '#shared/utils/date'

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
}
const MAX_PRESIGN_SIZE = 25 * 1024 * 1024 // 25MB

export default defineEventHandler(async (event) => {
  const s3 = getS3Config()
  if (!s3) {
    return {
      success: true,
      mode: 'multipart' as const,
      s3Configured: false,
      items: []
    }
  }

  const [body, actor] = await Promise.all([
    readBody(event).catch(() => ({})),
    resolveLocationActor(event)
  ])
  const safeBody = body || {}
  const files = Array.isArray(safeBody.files) ? safeBody.files : []
  if (files.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '업로드할 파일 메타데이터 목록(files)이 필요합니다.' })
  }
  if (files.length > 30) {
    throw createError({ statusCode: 400, statusMessage: '한 번에 최대 30장까지 업로드할 수 있습니다.' })
  }

  const defaultDate = typeof safeBody.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(safeBody.date)
    ? safeBody.date
    : getTodayKst()
  let userPrefix: string | null = null
  if (actor.isAuthenticated && actor.userId) {
    const db = await getDb()
    userPrefix = await resolveUserS3PhotoPrefix(db, actor.userId)
  }

  const items: {
    photoId: string
    fileName: string
    objectKey: string
    uploadUrl: string
    contentType: string
  }[] = []

  for (const f of files) {
    const fileName = String(f.fileName || 'photo.jpg').slice(0, 255)
    const mime = String(f.mimeType || 'image/jpeg').toLowerCase()
    const size = Number(f.fileSize) || 0
    const ext = ALLOWED_MIMES[mime]

    if (!ext) {
      throw createError({
        statusCode: 400,
        statusMessage: `지원하지 않는 이미지 형식입니다: ${fileName} (${mime})`
      })
    }
    if (size > MAX_PRESIGN_SIZE) {
      throw createError({
        statusCode: 400,
        statusMessage: `파일 크기가 25MB를 초과합니다: ${fileName}`
      })
    }

    const takenDate
      = typeof f.takenAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(f.takenAt)
        ? f.takenAt.slice(0, 10)
        : defaultDate

    const photoId = randomUUID()
    const objectKey = buildPhotoObjectKey(photoId, takenDate, ext, userPrefix)
    const uploadUrl = presignS3Url(s3, 'PUT', objectKey, { expiresIn: 600 })

    items.push({
      photoId,
      fileName,
      objectKey,
      uploadUrl,
      contentType: mime === 'image/jpg' ? 'image/jpeg' : mime
    })
  }

  return {
    success: true,
    mode: 'presigned' as const,
    s3Configured: true,
    items
  }
})

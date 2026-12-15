import { getDb } from '../../utils/db'
import { resolveUserS3PhotoPrefix } from '../../utils/photoStorage'
import { getS3Config, getS3ObjectReadUrl, listS3Objects } from '../../utils/s3Client'
import { requireAuthSession } from '../../utils/security'

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif)$/i

/**
 * 현재 로그인 사용자의 R2/S3 전용 Prefix 아래 사진 목록 및 타임라인 연결 상태 조회
 * (첨부 전 썸네일 미리보기 · 선택 첨부용)
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id

  const s3 = getS3Config()
  if (!s3) {
    return {
      success: true,
      s3Configured: false,
      bucket: '',
      prefix: '',
      totalCount: 0,
      linkedCount: 0,
      unlinkedCount: 0,
      truncated: false,
      items: []
    }
  }

  const query = getQuery(event)
  const maxObjects = Math.max(20, Math.min(2000, Number(query.limit) || 1000))

  const db = await getDb()
  const userPrefix = await resolveUserS3PhotoPrefix(db, userId)

  let listRes: Awaited<ReturnType<typeof listS3Objects>>
  try {
    listRes = await listS3Objects(s3, userPrefix, { maxObjects })
  } catch (err: unknown) {
    throw createError({
      statusCode: 502,
      statusMessage: `R2/S3 사진 목록 조회 실패: ${getErrorMessage(err)}`
    })
  }

  const imageObjects = listRes.objects
    .filter(obj => obj.key && !obj.key.endsWith('/') && IMAGE_EXT_RE.test(obj.key))
    .sort((a, b) => {
      const ta = a.lastModified ? Date.parse(a.lastModified) : 0
      const tb = b.lastModified ? Date.parse(b.lastModified) : 0
      if (tb !== ta) return tb - ta
      return b.key.localeCompare(a.key)
    })

  // 연결된 사진 조회 및 타임라인 이벤트 제목 별도 매칭 (Turso 상관 서브쿼리 회피)
  const linkedRows = await db.all<{
    id: string
    event_id: string
    journal_date: string
    file_path: string
    taken_at?: string | null
  }>(
    `SELECT id, event_id, journal_date, file_path, taken_at
     FROM event_photos
     WHERE COALESCE(storage_type, 'local_upload') IN ('s3', 's3_ref')
       AND file_path LIKE ?`,
    [`${userPrefix}%`]
  )

  const eventIds = Array.from(new Set(linkedRows.map(r => r.event_id).filter(Boolean)))
  const eventTitleMap = new Map<string, string>()
  if (eventIds.length > 0) {
    const placeholders = eventIds.map(() => '?').join(',')
    const evRows = await db.all<{ id: string, title: string, custom_title?: string | null }>(
      `SELECT id, title, custom_title FROM timeline_events WHERE id IN (${placeholders})`,
      eventIds
    )
    for (const ev of evRows) {
      eventTitleMap.set(ev.id, (ev.custom_title || ev.title || '').trim())
    }
  }

  const linkedByPath = new Map<string, {
    photoId: string
    eventId: string
    journalDate: string
    eventTitle: string
    takenAt: string | null
  }>()
  for (const r of linkedRows) {
    linkedByPath.set(r.file_path, {
      photoId: r.id,
      eventId: r.event_id,
      journalDate: r.journal_date,
      eventTitle: eventTitleMap.get(r.event_id) || '',
      takenAt: r.taken_at || null
    })
  }

  let linkedCount = 0
  const items = imageObjects.map((obj) => {
    const link = linkedByPath.get(obj.key)
    const linked = Boolean(link)
    if (linked) linkedCount++
    const fileName = obj.key.split('/').pop() || obj.key
    const relPath = obj.key.startsWith(userPrefix) ? obj.key.slice(userPrefix.length) : obj.key
    return {
      key: obj.key,
      relPath,
      fileName,
      size: obj.size,
      lastModified: obj.lastModified,
      previewUrl: getS3ObjectReadUrl(s3, obj.key, 3600),
      linked,
      linkedPhotoId: link?.photoId || null,
      linkedEventId: link?.eventId || null,
      linkedJournalDate: link?.journalDate || null,
      linkedEventTitle: link?.eventTitle || null,
      takenAt: link?.takenAt || null
    }
  })

  return {
    success: true,
    s3Configured: true,
    bucket: s3.bucket,
    prefix: userPrefix,
    totalCount: items.length,
    linkedCount,
    unlinkedCount: items.length - linkedCount,
    truncated: listRes.truncated,
    items
  }
})

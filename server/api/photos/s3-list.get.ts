import { getDb } from '../../utils/db'
import { getS3ObjectReadUrl, listS3Objects, type S3ListedObject } from '../../utils/s3Client'
import { getUserStorage } from '../../utils/userStorage'
import { isOwnedByFolderKind } from '#shared/utils/storageFolders'

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif)$/i

/**
 * 현재 로그인 사용자의 개인 저장소 사진 폴더 아래 사진 목록 및 타임라인 연결 상태 조회
 * (첨부 전 썸네일 미리보기 · 선택 첨부용)
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const userId = session.user.id

  const db = await getDb()
  const storage = await getUserStorage(db, userId)
  if (!storage) {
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
  const maxObjects = Math.max(20, Math.min(5000, Number(query.limit) || 2000))

  const s3 = storage.s3
  const photoFolders = storage.folderLists.photos
  const userPrefix = photoFolders.join(', ')

  const foundMap = new Map<string, { obj: S3ListedObject, baseDir: string }>()
  let truncated = false
  try {
    for (const dir of photoFolders) {
      const listRes = await listS3Objects(s3, dir, { maxObjects })
      if (listRes.truncated) truncated = true
      for (const obj of listRes.objects) {
        if (obj.key && !obj.key.endsWith('/') && IMAGE_EXT_RE.test(obj.key) && isOwnedByFolderKind(obj.key, 'photos', storage.folderLists)) {
          foundMap.set(obj.key, { obj, baseDir: dir })
        }
      }
    }
  } catch (err: unknown) {
    throw createError({
      statusCode: 502,
      statusMessage: `R2/S3 사진 목록 조회 실패: ${getErrorMessage(err)}`
    })
  }

  const imageObjects = Array.from(foundMap.values())
    .sort((a, b) => {
      const ta = a.obj.lastModified ? Date.parse(a.obj.lastModified) : 0
      const tb = b.obj.lastModified ? Date.parse(b.obj.lastModified) : 0
      if (tb !== ta) return tb - ta
      return b.obj.key.localeCompare(a.obj.key)
    })

  // 연결된 사진 조회 및 타임라인 이벤트 제목 별도 매칭 (Turso 상관 서브쿼리 회피)
  const linkedRows = await db.all<{
    id: string
    event_id: string | null
    journal_date: string
    file_path: string
    taken_at?: string | null
  }>(
    `SELECT id, event_id, journal_date, file_path, taken_at
     FROM event_photos
     WHERE COALESCE(storage_type, 'local_upload') IN ('s3', 's3_ref')
       AND user_id = ?`,
    [userId]
  )

  const eventIds = Array.from(new Set(linkedRows.map(r => r.event_id).filter((id): id is string => Boolean(id))))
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
    eventId: string | null
    journalDate: string
    eventTitle: string
    takenAt: string | null
  }>()
  for (const r of linkedRows) {
    linkedByPath.set(r.file_path, {
      photoId: r.id,
      eventId: r.event_id,
      journalDate: r.journal_date,
      eventTitle: eventTitleMap.get(r.event_id || '') || '',
      takenAt: r.taken_at || null
    })
  }

  let linkedCount = 0
  const items = imageObjects.map(({ obj, baseDir }) => {
    const link = linkedByPath.get(obj.key)
    const linked = Boolean(link?.eventId)
    if (linked) linkedCount++
    const fileName = obj.key.split('/').pop() || obj.key
    const relPath = obj.key.startsWith(baseDir) ? obj.key.slice(baseDir.length) : obj.key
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
    truncated,
    items
  }
})

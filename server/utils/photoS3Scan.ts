import { randomUUID } from 'node:crypto'
import { getDb } from './db'
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from './exifParser'
import { matchPhotoToEvent, type PhotoMatchEventCandidate } from './photoMatcher'
import { insertPhotoStatement, loadPhotoMatchRadii, resolvePhotoClientUrl } from './photoStorage'
import { getS3ObjectRangeWithMeta, listS3Objects, type S3ListedObject } from './s3Client'
import { requireUserStorage } from './userStorage'
import { normalizeKstTimestamp, toKstIso } from '#shared/utils/date'
import { sourceListSql, VISIT_SOURCES } from '#shared/utils/eventSources'
import { isOwnedByFolderKind } from '#shared/utils/storageFolders'
import type { z } from 'zod'
import type { scanS3PhotosSchema } from '#shared/schemas/photos'

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif)$/i
const HEADER_RANGE_BYTES = 131072
const FETCH_CONCURRENCY = 6

/**
 * 내 개인 저장소의 사진 폴더를 스캔해
 * 신규 이미지의 앞 128KB 헤더(EXIF GPS·촬영 시각)만 고속 추출 후 타임라인 방문 장소에 자동 매칭
 */
export async function scanUserS3Photos(userId: string, body: z.output<typeof scanS3PhotosSchema>) {
  const targetDate = body.date
  const directEventId = body.eventId
  const selectedKeysRaw = body.keys

  const maxFiles = Math.max(10, Math.min(5000, Number(body.maxFiles) || 2000))
  const db = await getDb()
  const storage = await requireUserStorage(db, userId)
  const s3 = storage.s3
  const photoFolders = storage.folderLists.photos
  const userPrefix = photoFolders.join(', ')

  // 직접 지정할 타임라인 이벤트 검증 (선택)
  let directEvent: {
    id: string
    journal_date: string
    title: string
    custom_title?: string | null
    lat?: number | null
    lng?: number | null
  } | null = null
  if (directEventId) {
    directEvent = (await db.get<{
      id: string
      journal_date: string
      title: string
      custom_title?: string | null
      lat?: number | null
      lng?: number | null
    }>(
      `SELECT id, journal_date, title, custom_title, lat, lng
       FROM timeline_events
       WHERE id = ? AND (user_id = ? OR user_id IS NULL)`,
      [directEventId, userId]
    )) || null
    if (!directEvent) {
      throw createError({ statusCode: 404, statusMessage: '사진을 첨부할 타임라인 이벤트를 찾을 수 없습니다.' })
    }
  }

  // 선택 키(keys)가 명시된 경우 버킷 전체 목록 상한(maxFiles)에 잘리지 않도록 직접 조회
  let imageObjects: S3ListedObject[]
  let truncated = false
  if (selectedKeysRaw.length > 0) {
    const deduped = Array.from(
      new Set(
        selectedKeysRaw.filter(
          k => photoFolders.some(p => k.startsWith(p))
            && isOwnedByFolderKind(k, 'photos', storage.folderLists)
            && !k.includes('..')
            && !k.endsWith('/')
            && IMAGE_EXT_RE.test(k)
        )
      )
    )
    imageObjects = deduped.map(key => ({
      key,
      size: 0,
      lastModified: null
    }))
  } else {
    const foundMap = new Map<string, S3ListedObject>()
    const monthSuffix = targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)
      ? `${targetDate.slice(0, 4)}/${targetDate.slice(5, 7)}/`
      : ''
    try {
      for (const dir of photoFolders) {
        let listRes: Awaited<ReturnType<typeof listS3Objects>>
        if (monthSuffix) {
          const monthRes = await listS3Objects(s3, `${dir}${monthSuffix}`, { maxObjects: maxFiles })
          const monthImages = monthRes.objects.filter(
            obj => Boolean(obj.key) && !obj.key.endsWith('/') && IMAGE_EXT_RE.test(obj.key) && isOwnedByFolderKind(obj.key, 'photos', storage.folderLists)
          )
          listRes = monthImages.length > 0
            ? monthRes
            : await listS3Objects(s3, dir, { maxObjects: maxFiles })
        } else {
          listRes = await listS3Objects(s3, dir, { maxObjects: maxFiles })
        }
        if (listRes.truncated) truncated = true
        for (const obj of listRes.objects) {
          if (obj.key && !obj.key.endsWith('/') && IMAGE_EXT_RE.test(obj.key) && isOwnedByFolderKind(obj.key, 'photos', storage.folderLists)) {
            foundMap.set(obj.key, obj)
          }
        }
      }
    } catch (err: unknown) {
      throw createError({
        statusCode: 502,
        statusMessage: `R2/S3 버킷 목록 조회 실패: ${getErrorMessage(err)}`
      })
    }
    imageObjects = Array.from(foundMap.values())
  }

  const existingRows = await db.all<{ file_path: string }>(
    `SELECT file_path
     FROM event_photos
     WHERE COALESCE(storage_type, 'local_upload') IN ('s3', 's3_ref')
       AND event_id IS NOT NULL
       AND user_id = ?`,
    [userId]
  )
  const existingSet = new Set<string>(existingRows.map(r => r.file_path))

  const newObjects: S3ListedObject[] = []
  let alreadyLinkedCount = 0
  for (const obj of imageObjects) {
    if (existingSet.has(obj.key)) {
      alreadyLinkedCount++
    } else {
      newObjects.push(obj)
    }
  }

  // 날짜별 타임라인 후보 조회 (Turso 상관 서브쿼리 회피: 별도 조회 후 메모리 매칭)
  const locationRadiusRows = await loadPhotoMatchRadii(db, userId)
  const findNearestRadius = (lat: number | null, lng: number | null): number => {
    if (lat === null || lng === null) return 30
    let bestDistSq = Infinity
    let bestRadius = 30
    for (const loc of locationRadiusRows) {
      const dLat = loc.lat - lat
      const dLng = loc.lng - lng
      if (Math.abs(dLat) > 0.0005 || Math.abs(dLng) > 0.0005) continue
      const distSq = dLat * dLat + dLng * dLng
      if (distSq < bestDistSq) {
        bestDistSq = distSq
        bestRadius = Number(loc.radius) || 30
      }
    }
    return bestRadius
  }

  const candidateCache = new Map<string, PhotoMatchEventCandidate[]>()
  const getCandidatesForDate = async (dateStr: string): Promise<PhotoMatchEventCandidate[]> => {
    if (!dateStr) return []
    if (candidateCache.has(dateStr)) return candidateCache.get(dateStr)!

    const rows = await db.all<PhotoMatchEventCandidate>(
      `
      SELECT
        e.id, e.journal_date, e.timestamp, e.title, e.custom_title,
        e.lat, e.lng, e.metadata_json, e.source, e.category
      FROM timeline_events e
      WHERE e.journal_date = ?
        AND (e.is_hidden IS NULL OR e.is_hidden = 0)
        AND e.source IN ${sourceListSql([...VISIT_SOURCES, 'manual'])}
        AND (e.user_id = ? OR e.user_id IS NULL)
      ORDER BY e.timestamp ASC
    `,
      [dateStr, userId]
    )
    const enriched = rows.map(r => ({
      ...r,
      radius: findNearestRadius(r.lat ?? null, r.lng ?? null)
    }))
    candidateCache.set(dateStr, enriched)
    return enriched
  }

  interface ScannedPhotoMeta {
    obj: S3ListedObject
    mime: string
    lat: number | null
    lng: number | null
    takenAt: string | null
  }

  // 앞 128KB 헤더를 병렬 배치(동시 6건)로 읽어 EXIF 및 파일 메타데이터 추출
  const scannedMetaList: ScannedPhotoMeta[] = []
  let failedReadCount = 0
  for (let i = 0; i < newObjects.length; i += FETCH_CONCURRENCY) {
    const chunk = newObjects.slice(i, i + FETCH_CONCURRENCY)
    const results = await Promise.all(
      chunk.map(async (obj): Promise<ScannedPhotoMeta | null> => {
        try {
          const { buffer: headerBuf, totalSize, lastModified } = await getS3ObjectRangeWithMeta(
            s3,
            obj.key,
            HEADER_RANGE_BYTES
          )
          const detected = detectImageMimeFromMagicBytes(headerBuf)
          if (!detected) {
            failedReadCount++
            return null
          }

          const exif = detected.mime === 'image/jpeg'
            ? extractExifFromJpeg(headerBuf)
            : { lat: null, lng: null, takenAt: null }

          const effectiveLastMod = obj.lastModified || lastModified
          const effectiveSize = obj.size > 0 ? obj.size : totalSize
          const lastModMs = effectiveLastMod ? Date.parse(effectiveLastMod) : NaN
          const fallbackTakenAt = Number.isFinite(lastModMs) ? toKstIso(lastModMs) : null
          return {
            obj: {
              key: obj.key,
              size: effectiveSize,
              lastModified: effectiveLastMod
            },
            mime: detected.mime,
            lat: exif.lat,
            lng: exif.lng,
            takenAt: normalizeKstTimestamp(exif.takenAt) || fallbackTakenAt
          }
        } catch (err: unknown) {
          failedReadCount++
          console.warn(`[scan-s3] 헤더 읽기 실패 (${obj.key}):`, getErrorMessage(err))
          return null
        }
      })
    )
    for (const r of results) {
      if (r) scannedMetaList.push(r)
    }
  }

  let skippedOtherDateCount = 0
  let newlyLinkedCount = 0
  let unmatchedCount = 0
  const unmatchedDates = new Set<string>()
  const matchedDates = new Set<string>()
  const linkedSamples: {
    id: string
    fileName: string
    eventId: string
    eventTitle: string
    journalDate: string
    matchReason: string
    distanceMeters: number | null
    url: string
  }[] = []

  const pendingInserts: {
    id: string
    eventId: string
    journalDate: string
    filePath: string
    fileName: string
    mime: string
    size: number
    lat: number | null
    lng: number | null
    takenAt: string | null
    externalPath: string
    eventTitle: string
    matchReason: string
    distanceMeters: number | null
  }[] = []

  for (const meta of scannedMetaList) {
    if (directEvent) {
      const id = randomUUID()
      const baseName = (meta.obj.key.split('/').pop() || 'photo.jpg').slice(0, 255)
      pendingInserts.push({
        id,
        eventId: directEvent.id,
        journalDate: directEvent.journal_date,
        filePath: meta.obj.key,
        fileName: baseName,
        mime: meta.mime,
        size: meta.obj.size,
        lat: meta.lat ?? directEvent.lat ?? null,
        lng: meta.lng ?? directEvent.lng ?? null,
        takenAt: meta.takenAt,
        externalPath: `s3://${s3.bucket}/${meta.obj.key}`,
        eventTitle: directEvent.custom_title || directEvent.title,
        matchReason: 'manual',
        distanceMeters: null
      })
      continue
    }

    const photoDate = meta.takenAt ? meta.takenAt.slice(0, 10) : ''
    if (targetDate && photoDate && photoDate !== targetDate) {
      skippedOtherDateCount++
      continue
    }

    const queryDate = targetDate || photoDate
    if (!queryDate) {
      unmatchedCount++
      continue
    }

    const candidates = await getCandidatesForDate(queryDate)
    if (candidates.length === 0) {
      unmatchedCount++
      unmatchedDates.add(queryDate)
      continue
    }

    const match = matchPhotoToEvent(candidates, {
      lat: meta.lat,
      lng: meta.lng,
      takenAt: meta.takenAt,
      preferredDate: queryDate
    })

    if (!match) {
      unmatchedCount++
      unmatchedDates.add(queryDate)
      continue
    }

    const id = randomUUID()
    const baseName = (meta.obj.key.split('/').pop() || 'photo.jpg').slice(0, 255)
    pendingInserts.push({
      id,
      eventId: match.event.id,
      journalDate: match.event.journal_date,
      filePath: meta.obj.key,
      fileName: baseName,
      mime: meta.mime,
      size: meta.obj.size,
      lat: meta.lat ?? match.event.lat ?? null,
      lng: meta.lng ?? match.event.lng ?? null,
      takenAt: meta.takenAt,
      externalPath: `s3://${s3.bucket}/${meta.obj.key}`,
      eventTitle: match.event.custom_title || match.event.title,
      matchReason: match.matchReason,
      distanceMeters: match.distanceMeters
    })
  }

  if (pendingInserts.length > 0) {
    await db.batch(pendingInserts.flatMap(item => [
      // 연결된 기록 없이 남아 있던 같은 사진은 새 연결로 바꿈
      { sql: 'DELETE FROM event_photos WHERE user_id = ? AND file_path = ? AND event_id IS NULL', args: [userId, item.filePath] },
      insertPhotoStatement({
        id: item.id,
        userId,
        eventId: item.eventId,
        journalDate: item.journalDate,
        filePath: item.filePath,
        originalName: item.fileName,
        mimeType: item.mime,
        fileSize: item.size,
        lat: item.lat,
        lng: item.lng,
        takenAt: item.takenAt,
        storageType: 's3_ref',
        externalPath: item.externalPath
      })
    ]))

    for (const item of pendingInserts) {
      newlyLinkedCount++
      matchedDates.add(item.journalDate)
      if (linkedSamples.length < 30) {
        linkedSamples.push({
          id: item.id,
          fileName: item.fileName,
          eventId: item.eventId,
          eventTitle: item.eventTitle,
          journalDate: item.journalDate,
          matchReason: item.matchReason,
          distanceMeters: item.distanceMeters,
          url: resolvePhotoClientUrl({ id: item.id })
        })
      }
    }
  }

  const directPlaceName = directEvent ? (directEvent.custom_title || directEvent.title) : ''
  const unmatchedDatePreview = Array.from(unmatchedDates).sort().slice(0, 3).join(', ')
  let resultMessage: string
  if (newlyLinkedCount > 0) {
    if (directEvent) {
      resultMessage = `선택한 장소(${directPlaceName})에 ${newlyLinkedCount}장 첨부 완료`
        + (alreadyLinkedCount > 0 ? ` (이미 연결됨 ${alreadyLinkedCount}장)` : '')
    } else {
      resultMessage = `R2/S3(${userPrefix}) 이미지 ${imageObjects.length}장 확인 · 신규 ${newlyLinkedCount}장 위치 자동 연결 완료`
        + (unmatchedCount > 0 ? ` (미매칭 ${unmatchedCount}장)` : '')
        + (alreadyLinkedCount > 0 ? ` (기존 ${alreadyLinkedCount}장 유지)` : '')
    }
  } else if (failedReadCount > 0) {
    resultMessage = `R2/S3 이미지 ${imageObjects.length}장 중 ${failedReadCount}장의 헤더를 읽지 못했습니다.`
  } else if (unmatchedCount > 0) {
    resultMessage = `이미지 ${imageObjects.length}장 확인 · `
      + (unmatchedDatePreview ? `촬영일(${unmatchedDatePreview})에 ` : '')
      + '자동 매칭되는 타임라인 방문 장소가 없습니다. 상단에서 날짜와 장소를 직접 지정해 첨부해 주세요.'
  } else {
    resultMessage = `R2/S3(${userPrefix}) 이미지 ${imageObjects.length}장 확인 · 새로 연결할 사진이 없습니다. (기존 ${alreadyLinkedCount}장)`
  }

  return {
    success: true,
    bucket: s3.bucket,
    prefix: userPrefix,
    scannedFiles: imageObjects.length,
    alreadyLinkedCount,
    skippedOtherDateCount,
    newlyLinkedCount,
    unmatchedCount,
    failedReadCount,
    truncated,
    matchedDates: Array.from(matchedDates).sort(),
    linkedSamples,
    message: resultMessage
  }
}

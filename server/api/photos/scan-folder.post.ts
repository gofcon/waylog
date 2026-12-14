import { randomUUID } from 'node:crypto'
import { getDb, isVercelEnvironment } from '../../utils/db'
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from '../../utils/exifParser'
import {
  collectImageFilesRecursive,
  normalizeComparePath,
  parsePhotoLibraryPaths,
  readFileHeaderBytes
} from '../../utils/photoFolderScanner'
import { matchPhotoToEvent, type PhotoMatchEventCandidate } from '../../utils/photoMatcher'
import { getConfiguredPhotoLibraryRoots } from '../../utils/photoStorage'
import { isValidDateStr, toKstLocalIso } from '#shared/utils/date'

export default defineEventHandler(async (event) => {
  if (isVercelEnvironment()) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Vercel 클라우드 환경에서는 로컬 PC 폴더를 직접 스캔할 수 없습니다. 사진 업로드(S3/R2 Pre-signed)를 이용해주세요.'
    })
  }

  const body = (await readBody(event).catch(() => ({}))) || {}
  const db = await getDb()

  const targetDate = typeof body.date === 'string' && body.date.trim() ? body.date.trim() : ''
  if (targetDate && !isValidDateStr(targetDate)) {
    throw createError({ statusCode: 400, statusMessage: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' })
  }

  let roots: string[]
  if (body.paths !== undefined) {
    roots = parsePhotoLibraryPaths(body.paths)
    if (body.savePaths !== false) {
      await db.run(
        `INSERT INTO settings (key, value) VALUES ('photo_library_paths', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [roots.join('\n')]
      )
    }
  } else {
    roots = await getConfiguredPhotoLibraryRoots(db)
  }

  if (roots.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '스캔할 사진 폴더 경로가 설정되지 않았습니다. 환경 설정 > 외부 데이터 연동에서 로컬 또는 Google Drive 폴더 경로를 입력해주세요.'
    })
  }

  const maxFiles = Math.max(10, Math.min(10000, Number(body.maxFiles) || 3000))
  const scanResult = collectImageFilesRecursive(roots, { maxFiles })

  if (scanResult.accessibleRoots.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: `지정된 사진 폴더에 접근할 수 없습니다: ${scanResult.missingRoots.join(', ')}`
    })
  }

  const existingRows = await db.all<{ external_path: string }>(
    'SELECT external_path FROM event_photos WHERE external_path IS NOT NULL AND external_path != \'\''
  )
  const existingSet = new Set<string>(existingRows.map(r => normalizeComparePath(r.external_path)))

  const candidateCache = new Map<string, PhotoMatchEventCandidate[]>()
  const getCandidatesForDate = async (dateStr: string): Promise<PhotoMatchEventCandidate[]> => {
    if (!dateStr) return []
    if (candidateCache.has(dateStr)) return candidateCache.get(dateStr)!

    const rows = await db.all<PhotoMatchEventCandidate>(
      `
      SELECT
        e.id, e.journal_date, e.timestamp, e.title, e.custom_title,
        e.lat, e.lng, e.metadata_json, e.source, e.category,
        (
          SELECT COALESCE(lc.radius, 30)
          FROM location_cache lc
          WHERE e.lat IS NOT NULL AND e.lng IS NOT NULL
            AND ABS(lc.lat - e.lat) <= 0.0005
            AND ABS(lc.lng - e.lng) <= 0.0005
          ORDER BY ((lc.lat - e.lat) * (lc.lat - e.lat) + (lc.lng - e.lng) * (lc.lng - e.lng)) ASC
          LIMIT 1
        ) as radius
      FROM timeline_events e
      WHERE e.journal_date = ?
        AND (e.is_hidden IS NULL OR e.is_hidden = 0)
        AND e.source IN ('owntracks', 'timeline', 'manual')
      ORDER BY e.timestamp ASC
    `,
      [dateStr]
    )
    candidateCache.set(dateStr, rows)
    return rows
  }

  let alreadyLinkedCount = 0
  let skippedOtherDateCount = 0
  let newlyLinkedCount = 0
  let unmatchedCount = 0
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

  for (const file of scanResult.files) {
    const normKey = normalizeComparePath(file.absPath)
    if (existingSet.has(normKey)) {
      alreadyLinkedCount++
      continue
    }

    let headerBuf: Buffer
    try {
      headerBuf = readFileHeaderBytes(file.absPath, 131072)
    } catch {
      continue
    }

    const detected = detectImageMimeFromMagicBytes(headerBuf)
    if (!detected) continue

    const exif = detected.mime === 'image/jpeg'
      ? extractExifFromJpeg(headerBuf)
      : { lat: null, lng: null, takenAt: null }

    const mtimeTakenAt = file.mtimeMs > 0 ? toKstLocalIso(file.mtimeMs) : null
    const effectiveTakenAt = exif.takenAt || mtimeTakenAt
    const photoDate = effectiveTakenAt ? effectiveTakenAt.slice(0, 10) : ''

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
      continue
    }

    const match = matchPhotoToEvent(candidates, {
      lat: exif.lat,
      lng: exif.lng,
      takenAt: effectiveTakenAt,
      preferredDate: queryDate
    })

    if (!match) {
      unmatchedCount++
      continue
    }

    const id = randomUUID()
    pendingInserts.push({
      id,
      eventId: match.event.id,
      journalDate: match.event.journal_date,
      fileName: file.fileName.slice(0, 255),
      mime: detected.mime,
      size: file.size,
      lat: exif.lat ?? match.event.lat ?? null,
      lng: exif.lng ?? match.event.lng ?? null,
      takenAt: effectiveTakenAt,
      externalPath: file.absPath,
      eventTitle: match.event.custom_title || match.event.title,
      matchReason: match.matchReason,
      distanceMeters: match.distanceMeters
    })
    existingSet.add(normKey)
  }

  if (pendingInserts.length > 0) {
    await db.transaction(async (tx) => {
      for (const item of pendingInserts) {
        await tx.run(
          `
          INSERT INTO event_photos (
            id, event_id, journal_date, file_path, original_name, mime_type, file_size,
            lat, lng, taken_at, caption, storage_type, external_path
          )
          VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, '', 'external_ref', ?)
        `,
          [
            item.id,
            item.eventId,
            item.journalDate,
            item.fileName,
            item.mime,
            item.size,
            item.lat,
            item.lng,
            item.takenAt,
            item.externalPath
          ]
        )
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
            url: `/api/photos/${item.id}`
          })
        }
      }
    })
  }

  return {
    success: true,
    accessibleRoots: scanResult.accessibleRoots,
    missingRoots: scanResult.missingRoots,
    scannedFiles: scanResult.files.length,
    alreadyLinkedCount,
    skippedOtherDateCount,
    newlyLinkedCount,
    unmatchedCount,
    truncated: scanResult.truncated,
    matchedDates: Array.from(matchedDates).sort(),
    linkedSamples,
    message:
      newlyLinkedCount > 0
        ? `총 ${scanResult.files.length}개 이미지 스캔 · 신규 ${newlyLinkedCount}장 위치 자동 연결 완료 (기존 연결 ${alreadyLinkedCount}장 유지)`
        : `총 ${scanResult.files.length}개 이미지 스캔 · 새로 연결할 사진이 없습니다. (기존 연결 ${alreadyLinkedCount}장, 미매칭 ${unmatchedCount}장)`
  }
})

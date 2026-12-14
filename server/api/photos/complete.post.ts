import { randomUUID } from 'node:crypto'
import { getDb } from '../../utils/db'
import { matchPhotoToEvent, type PhotoMatchEventCandidate } from '../../utils/photoMatcher'
import { resolvePhotoClientUrl } from '../../utils/photoStorage'

interface CompletePhotoItem {
  photoId?: string
  objectKey: string
  fileName: string
  mimeType: string
  fileSize?: number
  lat?: number | null
  lng?: number | null
  takenAt?: string | null
  caption?: string
}

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  const items: CompletePhotoItem[] = Array.isArray(body.items) ? body.items : []
  const directEventId = typeof body.eventId === 'string' ? body.eventId.trim() : ''
  const preferredDate = typeof body.date === 'string' ? body.date.trim() : ''

  if (items.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '완료 처리할 사진 목록(items)이 필요합니다.' })
  }

  const db = await getDb()

  interface DirectTargetEvent {
    id: string
    journal_date: string
    title: string
    custom_title?: string | null
    lat?: number | null
    lng?: number | null
  }
  let directEvent: DirectTargetEvent | null = null

  if (directEventId) {
    directEvent = (await db.get<DirectTargetEvent>(
      'SELECT id, journal_date, title, custom_title, lat, lng FROM timeline_events WHERE id = ?',
      [directEventId]
    )) || null
    if (!directEvent) {
      throw createError({ statusCode: 404, statusMessage: '사진을 첨부할 타임라인 이벤트를 찾을 수 없습니다.' })
    }
  }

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

  const attached: Record<string, unknown>[] = []
  const unmatched: Record<string, unknown>[] = []

  for (const item of items) {
    const objectKey = String(item.objectKey || '').trim()
    if (!objectKey || !objectKey.startsWith('photos/') || objectKey.includes('..')) {
      continue
    }

    const photoId = item.photoId && /^[a-zA-Z0-9_-]{8,64}$/.test(item.photoId) ? item.photoId : randomUUID()
    const fileName = String(item.fileName || 'photo.jpg').slice(0, 255)
    const mimeType = String(item.mimeType || 'image/jpeg').slice(0, 80)
    const fileSize = Math.max(0, Math.round(Number(item.fileSize) || 0))
    const lat = typeof item.lat === 'number' && Number.isFinite(item.lat) ? item.lat : null
    const lng = typeof item.lng === 'number' && Number.isFinite(item.lng) ? item.lng : null
    const takenAt = typeof item.takenAt === 'string' && item.takenAt.trim() ? item.takenAt.trim() : null
    const caption = typeof item.caption === 'string' ? item.caption.trim().slice(0, 300) : ''

    if (directEvent) {
      const finalLat = lat ?? directEvent.lat ?? null
      const finalLng = lng ?? directEvent.lng ?? null

      await db.run(
        `
        INSERT OR REPLACE INTO event_photos (
          id, event_id, journal_date, file_path, original_name, mime_type, file_size,
          lat, lng, taken_at, caption, storage_type
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 's3')
      `,
        [
          photoId,
          directEvent.id,
          directEvent.journal_date,
          objectKey,
          fileName,
          mimeType,
          fileSize,
          finalLat,
          finalLng,
          takenAt,
          caption
        ]
      )

      attached.push({
        fileName,
        eventId: directEvent.id,
        eventTitle: directEvent.custom_title || directEvent.title,
        journalDate: directEvent.journal_date,
        matchReason: 'direct',
        distanceMeters: null,
        photo: {
          id: photoId,
          event_id: directEvent.id,
          journal_date: directEvent.journal_date,
          url: resolvePhotoClientUrl({ id: photoId, storage_type: 's3', file_path: objectKey }),
          original_name: fileName,
          mime_type: mimeType,
          file_size: fileSize,
          lat: finalLat,
          lng: finalLng,
          taken_at: takenAt,
          caption,
          storage_type: 's3'
        }
      })
      continue
    }

    const candidateDates = Array.from(
      new Set([takenAt ? takenAt.slice(0, 10) : '', preferredDate].filter(Boolean))
    )
    const candidates: PhotoMatchEventCandidate[] = []
    for (const d of candidateDates) {
      candidates.push(...(await getCandidatesForDate(d)))
    }

    const match = matchPhotoToEvent(candidates, {
      lat,
      lng,
      takenAt,
      preferredDate: preferredDate || candidateDates[0] || null
    })

    if (!match) {
      unmatched.push({
        photoId,
        objectKey,
        fileName,
        mimeType,
        fileSize,
        lat,
        lng,
        takenAt,
        hasGps: lat !== null && lng !== null,
        reason: lat === null && !takenAt
          ? '사진에 GPS·촬영시각(EXIF) 정보가 없어 자동 매칭하지 못했습니다.'
          : '해당 날짜·반경 내 일치하는 방문 장소를 찾지 못했습니다. 아래에서 장소를 선택해 연결하세요.'
      })
      continue
    }

    const finalLat = lat ?? match.event.lat ?? null
    const finalLng = lng ?? match.event.lng ?? null

    await db.run(
      `
      INSERT OR REPLACE INTO event_photos (
        id, event_id, journal_date, file_path, original_name, mime_type, file_size,
        lat, lng, taken_at, caption, storage_type
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 's3')
    `,
      [
        photoId,
        match.event.id,
        match.event.journal_date,
        objectKey,
        fileName,
        mimeType,
        fileSize,
        finalLat,
        finalLng,
        takenAt,
        caption
      ]
    )

    attached.push({
      fileName,
      eventId: match.event.id,
      eventTitle: match.event.custom_title || match.event.title,
      journalDate: match.event.journal_date,
      matchReason: match.matchReason,
      distanceMeters: match.distanceMeters,
      timeDiffMinutes: match.timeDiffMinutes,
      photo: {
        id: photoId,
        event_id: match.event.id,
        journal_date: match.event.journal_date,
        url: resolvePhotoClientUrl({ id: photoId, storage_type: 's3', file_path: objectKey }),
        original_name: fileName,
        mime_type: mimeType,
        file_size: fileSize,
        lat: finalLat,
        lng: finalLng,
        taken_at: takenAt,
        caption,
        storage_type: 's3'
      }
    })
  }

  return {
    success: true,
    attachedCount: attached.length,
    unmatchedCount: unmatched.length,
    errorCount: 0,
    attached,
    unmatched,
    errors: [],
    message: directEvent
      ? `${attached.length}장의 사진이 "${directEvent.custom_title || directEvent.title}"에 첨부되었습니다.`
      : `총 ${items.length}장 중 ${attached.length}장 S3/R2 자동 첨부 완료${unmatched.length > 0 ? ` (미매칭 ${unmatched.length}장)` : ''}`
  }
})

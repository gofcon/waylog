import { createHash, randomUUID } from 'node:crypto'
import { getDb, isVercelEnvironment } from '../../utils/db'
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from '../../utils/exifParser'
import { matchPhotoToEvent, type PhotoMatchEventCandidate } from '../../utils/photoMatcher'
import { buildPhotoObjectKey, resolvePhotoClientUrl, resolveUserS3PhotoPrefix, savePhotoBuffer } from '../../utils/photoStorage'
import { getS3Config, putS3Object } from '../../utils/s3Client'
import { getTodayKst, isValidDateStr } from '#shared/utils/date'

const MAX_WEBHOOK_PHOTO_BYTES = 12 * 1024 * 1024

function looksLikeHeic(buf: Buffer): boolean {
  if (buf.length < 12) return false
  const ftyp = buf.subarray(4, 12).toString('ascii')
  return /^ftyp(?:heic|heix|hevc|hevx|mif1|msf1)/i.test(ftyp)
}

/**
 * iOS 단축어(Shortcuts) 및 모바일 자동화용 개인 사진 자동 업로드 엔드포인트 (POST /api/sync/photo)
 * - 개인 토큰(?token=glog_ph_... 또는 Authorization Bearer / X-Webhook-Token)으로 본인 계정에 자동 귀속
 * - 요청 본문: Raw Binary File(iOS 단축어 '파일' 모드) 및 multipart/form-data 모두 지원
 * - SHA-256 내용 해시 기반 자동 중복 제거 (하루 여러 번 실행해도 중복 업로드/저장 방지)
 * - R2/S3 설정 시 사용자 전용 Prefix(photos/u/{userId}/YYYY-MM/sc_{hash}.{ext})로 저장 후 EXIF 기반 타임라인 자동 매칭
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const authHeader = getHeader(event, 'authorization') || ''
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  const headerToken = (getHeader(event, 'x-webhook-token') || '').trim()
  const queryToken = typeof query.token === 'string' ? query.token.trim() : ''
  const providedToken = bearerToken || headerToken || queryToken

  if (!providedToken) {
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않거나 누락된 사진 업로드 토큰입니다.'
    })
  }

  const db = await getDb()
  const webhook = await db.get<{ user_id: string, enabled: number }>(
    'SELECT user_id, enabled FROM user_photo_webhooks WHERE token = ?',
    [providedToken]
  )

  if (!webhook) {
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않은 사진 업로드 토큰입니다.'
    })
  }

  if (Number(webhook.enabled) !== 1) {
    throw createError({
      statusCode: 403,
      statusMessage: '사용자가 사진 자동 업로드 수신을 일시 중지했습니다.'
    })
  }

  const userId = webhook.user_id
  const contentType = (getHeader(event, 'content-type') || '').toLowerCase()

  let fileBuffer: Buffer | null = null
  let originalName = typeof query.filename === 'string' && query.filename.trim()
    ? query.filename.trim().slice(0, 255)
    : ''
  let caption = typeof query.caption === 'string' ? query.caption.trim().slice(0, 300) : ''
  let preferredDate = typeof query.date === 'string' && isValidDateStr(query.date.trim())
    ? query.date.trim()
    : ''

  if (contentType.includes('multipart/form-data')) {
    const parts = await readMultipartFormData(event)
    if (parts) {
      for (const part of parts) {
        if (part.filename && part.data?.length) {
          fileBuffer = part.data
          if (!originalName) originalName = part.filename.slice(0, 255)
        } else if (part.name === 'file' && part.data?.length && !fileBuffer) {
          fileBuffer = part.data
        } else if (part.name === 'caption' && part.data?.length) {
          caption = part.data.toString('utf8').trim().slice(0, 300)
        } else if (part.name === 'date' && part.data?.length) {
          const d = part.data.toString('utf8').trim()
          if (isValidDateStr(d)) preferredDate = d
        }
      }
    }
  } else {
    const raw = await readRawBody(event, false)
    if (Buffer.isBuffer(raw)) {
      fileBuffer = raw
    } else if (typeof raw === 'string' && raw.length > 0) {
      fileBuffer = Buffer.from(raw, 'binary')
    }
  }

  if (!fileBuffer || fileBuffer.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '업로드할 사진 파일 본문이 비어 있습니다. iOS 단축어에서 요청 본문을 [파일]로 설정해 주세요.'
    })
  }

  if (fileBuffer.length > MAX_WEBHOOK_PHOTO_BYTES) {
    throw createError({
      statusCode: 413,
      statusMessage: '사진 파일 크기가 너무 큽니다. 단축어에서 [이미지 변환 → JPEG] 단계를 추가해 주세요.'
    })
  }

  const detected = detectImageMimeFromMagicBytes(fileBuffer)
  if (!detected) {
    if (looksLikeHeic(fileBuffer)) {
      throw createError({
        statusCode: 415,
        statusMessage: 'HEIC 원본 형식은 지원되지 않습니다. iOS 단축어에서 전송 전에 [이미지 변환 → JPEG (메타데이터 보존)] 동작을 추가해 주세요.'
      })
    }
    throw createError({
      statusCode: 400,
      statusMessage: '지원하지 않는 이미지 형식입니다. (JPEG, PNG, WebP, GIF 지원)'
    })
  }

  const exif = detected.mime === 'image/jpeg'
    ? extractExifFromJpeg(fileBuffer)
    : { lat: null, lng: null, takenAt: null }

  const hash16 = createHash('sha256').update(fileBuffer).digest('hex').slice(0, 16)
  const deterministicId = `sc_${hash16}`
  const photoDate = exif.takenAt?.slice(0, 10) || preferredDate || getTodayKst()
  const finalFileName = originalName || `shortcut_${photoDate}_${hash16.slice(0, 6)}.${detected.ext}`

  const s3 = getS3Config()
  const userPrefix = await resolveUserS3PhotoPrefix(db, userId)
  const s3ObjectKey = buildPhotoObjectKey(deterministicId, photoDate, detected.ext, userPrefix)

  // 이미 동일 해시 사진이 등록되어 있으면 중복 업로드/저장 방지
  const existingPhoto = await db.get<{ id: string, event_id: string, journal_date: string }>(
    `SELECT id, event_id, journal_date
     FROM event_photos
     WHERE file_path = ? OR file_path LIKE ?
     LIMIT 1`,
    [s3ObjectKey, `%/${deterministicId}.${detected.ext}`]
  )
  if (existingPhoto) {
    return {
      success: true,
      duplicate: true,
      attached: true,
      id: existingPhoto.id,
      eventId: existingPhoto.event_id,
      journalDate: existingPhoto.journal_date,
      message: '이미 등록된 사진입니다.'
    }
  }

  let storedPath: string
  let storageType: 's3' | 'local_upload'
  if (s3) {
    await putS3Object(s3, s3ObjectKey, fileBuffer, detected.mime)
    storedPath = s3ObjectKey
    storageType = 's3'
  } else {
    if (isVercelEnvironment()) {
      throw createError({
        statusCode: 503,
        statusMessage: '클라우드 환경에서는 R2/S3 스토리지 환경변수가 필요합니다.'
      })
    }
    storedPath = savePhotoBuffer(deterministicId, photoDate, detected.ext, fileBuffer)
    storageType = 'local_upload'
  }

  // 사용자 타임라인 방문 후보 조회 (Turso 상관 서브쿼리 회피: 별도 조회 후 메모리 매칭)
  const [eventRows, locationRows] = await Promise.all([
    db.all<PhotoMatchEventCandidate>(
      `
      SELECT
        e.id, e.journal_date, e.timestamp, e.title, e.custom_title,
        e.lat, e.lng, e.metadata_json, e.source, e.category
      FROM timeline_events e
      WHERE e.journal_date = ?
        AND (e.is_hidden IS NULL OR e.is_hidden = 0)
        AND e.source IN ('owntracks', 'timeline', 'manual')
        AND (e.user_id = ? OR e.user_id IS NULL)
      ORDER BY e.timestamp ASC
    `,
      [photoDate, userId]
    ),
    db.all<{ lat: number, lng: number, radius: number }>(
      'SELECT lat, lng, COALESCE(radius, 30) as radius FROM location_cache WHERE lat IS NOT NULL AND lng IS NOT NULL'
    )
  ])

  const candidates = eventRows.map((ev) => {
    let bestDistSq = Infinity
    let bestRadius = 30
    if (ev.lat != null && ev.lng != null) {
      for (const loc of locationRows) {
        const dLat = loc.lat - ev.lat
        const dLng = loc.lng - ev.lng
        if (Math.abs(dLat) > 0.0005 || Math.abs(dLng) > 0.0005) continue
        const distSq = dLat * dLat + dLng * dLng
        if (distSq < bestDistSq) {
          bestDistSq = distSq
          bestRadius = Number(loc.radius) || 30
        }
      }
    }
    return { ...ev, radius: bestRadius }
  })

  const match = candidates.length > 0
    ? matchPhotoToEvent(candidates, {
        lat: exif.lat,
        lng: exif.lng,
        takenAt: exif.takenAt,
        preferredDate: photoDate
      })
    : null

  await db.run(
    `UPDATE user_photo_webhooks
     SET last_received_at = CURRENT_TIMESTAMP,
         received_count = COALESCE(received_count, 0) + 1
     WHERE user_id = ?`,
    [userId]
  )

  if (!match) {
    return {
      success: true,
      duplicate: false,
      attached: false,
      storageType,
      objectKey: storedPath,
      journalDate: photoDate,
      message: s3
        ? 'R2 내 전용 경로에 안전하게 저장되었습니다. GPS 동기화 후 [R2/S3 폴더 스캔]을 누르면 타임라인에 자동 연결됩니다.'
        : '사진은 저장되었으나 해당 날짜의 방문 일정을 찾지 못했습니다.'
    }
  }

  const photoId = randomUUID()
  const finalLat = exif.lat ?? match.event.lat ?? null
  const finalLng = exif.lng ?? match.event.lng ?? null

  await db.run(
    `
    INSERT INTO event_photos (
      id, event_id, journal_date, file_path, original_name, mime_type, file_size,
      lat, lng, taken_at, caption, storage_type, user_id
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    [
      photoId,
      match.event.id,
      match.event.journal_date,
      storedPath,
      finalFileName,
      detected.mime,
      fileBuffer.length,
      finalLat,
      finalLng,
      exif.takenAt,
      caption,
      storageType,
      userId
    ]
  )

  return {
    success: true,
    duplicate: false,
    attached: true,
    id: photoId,
    eventId: match.event.id,
    eventTitle: match.event.custom_title || match.event.title,
    journalDate: match.event.journal_date,
    matchReason: match.matchReason,
    url: resolvePhotoClientUrl({ id: photoId, storage_type: storageType, file_path: storedPath }),
    message: `"${match.event.custom_title || match.event.title}" 장소에 사진이 자동 첨부되었습니다.`
  }
})

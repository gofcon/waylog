/**
 * WhatsApp 웹훅 메시지 적재 (sync/whatsapp 에서 분리)
 * - 발신자 판정은 순수 함수(decideWhatsAppSender)로, 메시지 종류별 저장은 ingestWhatsAppMessage 로 처리
 */
import { randomUUID } from 'node:crypto'
import { isVercelEnvironment, type WaylogDb } from './db'
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from './exifParser'
import { ingestExpenseEvent } from './expenseIngest'
import { getKakaoApiKey, reverseGeocode } from './geocoding'
import { buildPhotoObjectKey, savePhotoBuffer } from './photoStorage'
import { putS3Object, type S3Config } from './s3Client'
import { classifyWhatsAppText, type NormalizedWhatsAppMessage } from './whatsappParser'
import { parsePlaceTag } from '#shared/utils/placeTag'

const MAX_WHATSAPP_MEDIA_BYTES = 15 * 1024 * 1024
const ALLOWED_META_MEDIA_HOST_RE = /(?:^|\.)(?:fbsbx\.com|whatsapp\.net|facebook\.com|fbcdn\.net)$/i

export async function resolveMappedUserId(
  db: WaylogDb,
  senderPhone: string,
  userMap: Map<string, string>
): Promise<string | null> {
  const mappedRef = userMap.get(senderPhone)
  if (!mappedRef) return null

  const row = await db.get<{ id: string }>(
    'SELECT id FROM user WHERE id = ? OR LOWER(email) = LOWER(?) LIMIT 1',
    [mappedRef, mappedRef]
  )
  return row?.id || null
}

async function downloadWhatsAppImage(
  mediaId: string,
  accessToken: string
): Promise<{ buffer: Buffer, mime: string, ext: string } | null> {
  try {
    const metaRes = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(mediaId)}`, {
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    })
    if (!metaRes.ok) {
      console.warn('[WhatsApp] 미디어 메타데이터 조회 실패:', metaRes.status)
      return null
    }

    const meta = (await metaRes.json()) as { url?: string }
    if (!meta?.url) return null

    const mediaUrl = new URL(meta.url)
    if (mediaUrl.protocol !== 'https:' || !ALLOWED_META_MEDIA_HOST_RE.test(mediaUrl.hostname)) {
      console.warn('[WhatsApp] 허용되지 않은 미디어 호스트 차단:', mediaUrl.hostname)
      return null
    }

    const binRes = await fetch(mediaUrl.toString(), {
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    })
    if (!binRes.ok) {
      console.warn('[WhatsApp] 미디어 다운로드 실패:', binRes.status)
      return null
    }

    const arrayBuf = await binRes.arrayBuffer()
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_WHATSAPP_MEDIA_BYTES) {
      return null
    }

    const buffer = Buffer.from(arrayBuf)
    const detected = detectImageMimeFromMagicBytes(buffer)
    if (!detected) return null

    return { buffer, mime: detected.mime, ext: detected.ext }
  } catch (err: unknown) {
    console.warn('[WhatsApp] 이미지 다운로드 오류:', getErrorMessage(err))
    return null
  }
}

export interface WhatsAppIngestContext {
  accessToken: string
  s3: S3Config | null
  /** 위치 메시지 역지오코딩용 (처음 필요할 때 조회) */
  kakaoApiKey?: string
}

/**
 * 메시지 한 건을 활동 내역(is_applied = 0)에 저장
 * - 텍스트: 지출 패턴이면 지출, 아니면 메모 / 위치: 방문 / 이미지: 미디어(+사진 첨부)
 */
export async function ingestWhatsAppMessage(
  db: WaylogDb,
  msg: NormalizedWhatsAppMessage,
  userId: string | null,
  ctx: WhatsAppIngestContext
): Promise<'saved' | 'skipped'> {
  const s3 = ctx.s3
  if (msg.type === 'text') {
    const classified = classifyWhatsAppText(msg.text)

    if (classified.kind === 'expense') {
      const res = await ingestExpenseEvent(db, {
        rawText: classified.cleanText,
        appName: 'WhatsApp',
        timestamp: msg.timestamp,
        userId: userId || undefined
      })

      return res.inserted ? 'saved' : 'skipped'
    }

    // 일반 메모 -> 활동 내역(is_applied = 0)에 먼저 적재 (검토 후 일기 반영)
    // `[장소] 메모` · `메모 @장소` 형식이면 장소 이름을 따로 보관 (방문 노드 연결에 사용)
    const { place: placeHint, text: memoText } = parsePlaceTag(classified.cleanText)
    const memo = placeHint ? classifyWhatsAppText(memoText) : classified
    await db.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, \'\', \'\')', [msg.dateStr])
    const metaJson = JSON.stringify({
      channel: 'whatsapp',
      wamid: msg.wamid,
      senderPhone: msg.from,
      senderName: msg.senderName,
      rawText: msg.text,
      ...(placeHint ? { placeHint } : {})
    })

    const ins = await db.run(
      `
      INSERT OR IGNORE INTO timeline_events (
        id, journal_date, timestamp, source, category, title, description,
        amount, lat, lng, metadata_json, is_applied, user_id
      )
      VALUES (?, ?, ?, 'whatsapp', 'custom', ?, ?, NULL, NULL, NULL, ?, 0, ?)
    `,
      [msg.eventId, msg.dateStr, msg.timestamp, memo.title, memo.description, metaJson, userId]
    )

    return ins.changes > 0 ? 'saved' : 'skipped'
  }

  if (msg.type === 'location' && msg.location) {
    let placeTitle = msg.location.name
    let placeAddress = msg.location.address

    if (!placeTitle) {
      if (kakaoApiKey === undefined) {
        kakaoApiKey = await getKakaoApiKey()
      }
      try {
        const geo = await reverseGeocode(msg.location.lat, msg.location.lng, ctx.kakaoApiKey, userId)
        if (geo?.title) {
          placeTitle = geo.title
          if (!placeAddress) placeAddress = geo.address
        }
      } catch { /* ignore */ }
    }
    if (!placeTitle) placeTitle = 'WhatsApp 공유 위치'

    await db.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, \'\', \'\')', [msg.dateStr])
    const metaJson = JSON.stringify({
      channel: 'whatsapp',
      wamid: msg.wamid,
      senderPhone: msg.from,
      senderName: msg.senderName,
      semanticType: 'VISIT',
      rawLocation: { lat: msg.location.lat, lng: msg.location.lng }
    })

    const ins = await db.run(
      `
      INSERT OR IGNORE INTO timeline_events (
        id, journal_date, timestamp, source, category, title, description,
        amount, lat, lng, metadata_json, is_applied, user_id
      )
      VALUES (?, ?, ?, 'whatsapp', 'location', ?, ?, NULL, ?, ?, ?, 0, ?)
    `,
      [
        msg.eventId,
        msg.dateStr,
        msg.timestamp,
        placeTitle,
        placeAddress || '',
        msg.location.lat,
        msg.location.lng,
        metaJson,
        userId
      ]
    )

    return ins.changes > 0 ? 'saved' : 'skipped'
  }

  if (msg.type === 'image' && msg.image) {
    const caption = msg.image.caption
    const title = caption ? (caption.length <= 60 ? caption : `${caption.slice(0, 57)}...`) : 'WhatsApp 사진'
    const description = caption && caption.length > 60 ? caption : caption

    let downloaded: { buffer: Buffer, mime: string, ext: string } | null = null
    let exifLat: number | null = null
    let exifLng: number | null = null
    let exifTakenAt: string | null = null

    const canPersistPhoto = Boolean(ctx.accessToken && (s3 || !isVercelEnvironment()))
    if (canPersistPhoto) {
      downloaded = await downloadWhatsAppImage(msg.image.mediaId, ctx.accessToken)
      if (downloaded && downloaded.mime === 'image/jpeg') {
        const exif = extractExifFromJpeg(downloaded.buffer)
        exifLat = exif.lat
        exifLng = exif.lng
        exifTakenAt = exif.takenAt
      }
    }

    await db.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, \'\', \'\')', [msg.dateStr])
    const metaJson = JSON.stringify({
      channel: 'whatsapp',
      wamid: msg.wamid,
      senderPhone: msg.from,
      senderName: msg.senderName,
      mediaId: msg.image.mediaId,
      caption
    })

    const ins = await db.run(
      `
      INSERT OR IGNORE INTO timeline_events (
        id, journal_date, timestamp, source, category, title, description,
        amount, lat, lng, metadata_json, is_applied, user_id
      )
      VALUES (?, ?, ?, 'whatsapp', 'media', ?, ?, NULL, ?, ?, ?, 0, ?)
    `,
      [
        msg.eventId,
        msg.dateStr,
        msg.timestamp,
        title,
        description,
        exifLat,
        exifLng,
        metaJson,
        userId
      ]
    )

    if (ins.changes === 0) return 'skipped'

    if (downloaded) {
      try {
        const photoId = randomUUID()
        let filePath: string
        let storageType: 's3' | 'local_upload'

        if (s3) {
          filePath = buildPhotoObjectKey(photoId, msg.dateStr, downloaded.ext)
          await putS3Object(s3, filePath, downloaded.buffer, downloaded.mime)
          storageType = 's3'
        } else {
          filePath = savePhotoBuffer(photoId, msg.dateStr, downloaded.ext, downloaded.buffer)
          storageType = 'local_upload'
        }

        await db.run(
          `
          INSERT INTO event_photos (
            id, event_id, journal_date, file_path, original_name, mime_type,
            file_size, lat, lng, taken_at, caption, storage_type, user_id
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          [
            photoId,
            msg.eventId,
            msg.dateStr,
            filePath,
            `whatsapp_${msg.wamid.slice(-8)}.${downloaded.ext}`,
            downloaded.mime,
            downloaded.buffer.length,
            exifLat,
            exifLng,
            exifTakenAt || msg.timestamp,
            caption,
            storageType,
            userId
          ]
        )
      } catch (photoErr: unknown) {
        console.warn('[WhatsApp] 사진 저장 실패 (이벤트는 유지됨):', getErrorMessage(photoErr))
      }
    }
    return 'saved'
  }
  return 'skipped'
}

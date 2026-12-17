import { randomUUID } from 'node:crypto'
import { getDb, isVercelEnvironment, type WaylogDb } from '../../utils/db'
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from '../../utils/exifParser'
import { ingestExpenseEvent } from '../../utils/expenseIngest'
import { getKakaoApiKey, reverseGeocode } from '../../utils/geocoding'
import { buildPhotoObjectKey, savePhotoBuffer } from '../../utils/photoStorage'
import { getS3Config, putS3Object } from '../../utils/s3Client'
import {
  classifyWhatsAppText,
  extractWhatsAppMessages,
  parseWhatsAppAllowedNumbers,
  parseWhatsAppUserMap,
  verifyWhatsAppSignature
} from '../../utils/whatsappParser'

const MAX_WHATSAPP_MEDIA_BYTES = 15 * 1024 * 1024
const ALLOWED_META_MEDIA_HOST_RE = /(?:^|\.)(?:fbsbx\.com|whatsapp\.net|facebook\.com|fbcdn\.net)$/i

async function resolveMappedUserId(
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

/**
 * Meta WhatsApp Cloud API Webhook 수신 엔드포인트 (POST /api/sync/whatsapp)
 * - 모든 수신 항목은 활동 내역(/activity, is_applied = 0)에 먼저 적재되어 검토 후 일기에 선택 반영됩니다.
 * - 텍스트 메시지: 지출 패턴 자동 판별 시 지출 이벤트로, 일반 텍스트는 메모 이벤트로 저장
 * - 위치 공유 메시지: 역지오코딩 후 방문 위치 이벤트로 저장
 * - 이미지 메시지: WHATSAPP_ACCESS_TOKEN (+ Vercel에서는 S3/R2) 설정 시 사진 파일까지 자동 첨부
 */
export default defineEventHandler(async (event) => {
  const rawBody = await readRawBody(event, false)
  const rawBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8')

  const db = await getDb()
  const waSettingRows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'whatsapp_app_secret\', \'whatsapp_allowed_numbers\', \'whatsapp_user_map\', \'whatsapp_access_token\')'
  )
  const waSettings: Record<string, string> = {}
  for (const r of waSettingRows) {
    waSettings[r.key] = (r.value || '').trim()
  }

  // WHATSAPP_APP_SECRET (환경변수 우선, DB settings 폴백)으로 Meta X-Hub-Signature-256 서명 필수 검증
  // 세션 없이 호출되는 공개 웹훅이므로 App Secret 미설정 시에도 거부
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || waSettings.whatsapp_app_secret || ''
  if (!appSecret) {
    throw createError({
      statusCode: 503,
      statusMessage: 'WhatsApp App Secret이 설정되지 않아 웹훅을 받을 수 없습니다. 관리자 설정에서 App Secret을 입력해 주세요.'
    })
  }
  const signature = getHeader(event, 'x-hub-signature-256')
  if (!verifyWhatsAppSignature(rawBuffer, signature, appSecret)) {
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않은 WhatsApp 웹훅 서명(X-Hub-Signature-256)입니다.'
    })
  }

  let payload: unknown
  try {
    payload = JSON.parse(rawBuffer.toString('utf8') || '{}')
  } catch {
    throw createError({
      statusCode: 400,
      statusMessage: '유효한 JSON 요청 본문이 필요합니다.'
    })
  }

  const messages = extractWhatsAppMessages(payload)
  if (messages.length === 0) {
    // 읽음/전송 상태(statuses) 웹훅은 즉시 200 OK 반환
    return { success: true, received: 0, saved: 0, skipped: 0 }
  }

  const allowedNumbers = parseWhatsAppAllowedNumbers(
    process.env.WHATSAPP_ALLOWED_NUMBERS?.trim() || waSettings.whatsapp_allowed_numbers
  )
  const userMap = parseWhatsAppUserMap(
    process.env.WHATSAPP_USER_MAP?.trim() || waSettings.whatsapp_user_map
  )
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || waSettings.whatsapp_access_token || ''

  // 사용자별 개인 WhatsApp 연결(user_whatsapp_links) 조회 (번호 -> { user_id, enabled })
  const userLinkRows = await db.all<{ user_id: string, phone_number: string, enabled: number }>(
    'SELECT user_id, phone_number, enabled FROM user_whatsapp_links'
  )
  const userLinkByPhone = new Map<string, { userId: string, enabled: boolean }>()
  for (const r of userLinkRows) {
    if (r.phone_number) {
      userLinkByPhone.set(r.phone_number, {
        userId: r.user_id,
        enabled: Number(r.enabled) === 1
      })
    }
  }

  const s3 = getS3Config()
  let kakaoApiKey: string | undefined

  let savedCount = 0
  let skippedCount = 0

  for (const msg of messages) {
    const personalLink = userLinkByPhone.get(msg.from)
    let resolvedUserId: string | null

    if (personalLink) {
      // 사용자가 본인 WhatsApp 수신을 꺼둔 경우 즉시 스킵 (관리자 화이트리스트보다 개인 opt-out 우선)
      if (!personalLink.enabled) {
        skippedCount++
        continue
      }
      resolvedUserId = personalLink.userId
    } else {
      if (allowedNumbers.size > 0 && !allowedNumbers.has(msg.from)) {
        skippedCount++
        continue
      }
      resolvedUserId = await resolveMappedUserId(db, msg.from, userMap)
      // 개인 번호 연결을 사용하는 환경에서 미등록·미허용 발신자는 차단
      if (allowedNumbers.size === 0 && userLinkByPhone.size > 0 && !resolvedUserId) {
        skippedCount++
        continue
      }
    }

    if (msg.type === 'text') {
      const classified = classifyWhatsAppText(msg.text)

      if (classified.kind === 'expense') {
        const res = await ingestExpenseEvent(db, {
          rawText: classified.cleanText,
          appName: 'WhatsApp',
          timestamp: msg.timestamp,
          userId: resolvedUserId || undefined
        })

        if (res.inserted) {
          savedCount++
        } else {
          skippedCount++
        }
        continue
      }

      // 일반 메모 -> 활동 내역(is_applied = 0)에 먼저 적재 (검토 후 일기 반영)
      await db.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, \'\', \'\')', [msg.dateStr])
      const metaJson = JSON.stringify({
        channel: 'whatsapp',
        wamid: msg.wamid,
        senderPhone: msg.from,
        senderName: msg.senderName,
        rawText: msg.text
      })

      const ins = await db.run(
        `
        INSERT OR IGNORE INTO timeline_events (
          id, journal_date, timestamp, source, category, title, description,
          amount, lat, lng, metadata_json, is_applied, user_id
        )
        VALUES (?, ?, ?, 'whatsapp', 'custom', ?, ?, NULL, NULL, NULL, ?, 0, ?)
      `,
        [msg.eventId, msg.dateStr, msg.timestamp, classified.title, classified.description, metaJson, resolvedUserId]
      )

      if (ins.changes > 0) {
        savedCount++
      } else {
        skippedCount++
      }
      continue
    }

    if (msg.type === 'location' && msg.location) {
      let placeTitle = msg.location.name
      let placeAddress = msg.location.address

      if (!placeTitle) {
        if (kakaoApiKey === undefined) {
          kakaoApiKey = await getKakaoApiKey()
        }
        try {
          const geo = await reverseGeocode(msg.location.lat, msg.location.lng, kakaoApiKey, resolvedUserId)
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
          resolvedUserId
        ]
      )

      if (ins.changes > 0) {
        savedCount++
      } else {
        skippedCount++
      }
      continue
    }

    if (msg.type === 'image' && msg.image) {
      const caption = msg.image.caption
      const title = caption ? (caption.length <= 60 ? caption : `${caption.slice(0, 57)}...`) : 'WhatsApp 사진'
      const description = caption && caption.length > 60 ? caption : caption

      let downloaded: { buffer: Buffer, mime: string, ext: string } | null = null
      let exifLat: number | null = null
      let exifLng: number | null = null
      let exifTakenAt: string | null = null

      const canPersistPhoto = Boolean(accessToken && (s3 || !isVercelEnvironment()))
      if (canPersistPhoto) {
        downloaded = await downloadWhatsAppImage(msg.image.mediaId, accessToken)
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
          resolvedUserId
        ]
      )

      if (ins.changes > 0) {
        savedCount++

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
                file_size, lat, lng, taken_at, caption, storage_type
              )
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                storageType
              ]
            )
          } catch (photoErr: unknown) {
            console.warn('[WhatsApp] 사진 저장 실패 (이벤트는 유지됨):', getErrorMessage(photoErr))
          }
        }
      } else {
        skippedCount++
      }
    }
  }

  return {
    success: true,
    received: messages.length,
    saved: savedCount,
    skipped: skippedCount
  }
})

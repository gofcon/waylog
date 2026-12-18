import { randomUUID } from 'node:crypto'
import { getDb, isVercelEnvironment } from '../../utils/db'
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from '../../utils/exifParser'
import { ingestExpenseEvent } from '../../utils/expenseIngest'
import { getKakaoApiKey, reverseGeocode } from '../../utils/geocoding'
import { buildPhotoObjectKey, resolveUserS3PhotoPrefix, savePhotoBuffer } from '../../utils/photoStorage'
import { getS3Config, putS3Object } from '../../utils/s3Client'
import { extractTelegramMessage, verifyTelegramSecretToken } from '../../utils/telegramParser'
import { classifyWhatsAppText } from '../../utils/whatsappParser'
import { tryAutoLinkNodes } from '../../utils/nodeLinks'
import { parsePlaceTag } from '#shared/utils/placeTag'

const MAX_TELEGRAM_PHOTO_BYTES = 15 * 1024 * 1024

async function sendTelegramReply(botToken: string, chatId: string, text: string): Promise<void> {
  if (!botToken || !chatId || !text) return
  try {
    await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(5000)
    })
  } catch (err: unknown) {
    console.warn('[Telegram] 응답 전송 실패:', getErrorMessage(err))
  }
}

async function downloadTelegramPhoto(
  botToken: string,
  fileId: string
): Promise<{ buffer: Buffer, mime: string, ext: string } | null> {
  if (!botToken || !fileId) return null
  try {
    const fileRes = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getFile?file_id=${encodeURIComponent(fileId)}`,
      { signal: AbortSignal.timeout(8000) }
    )
    if (!fileRes.ok) return null
    const meta = (await fileRes.json()) as { ok?: boolean, result?: { file_path?: string } }
    const filePath = meta?.result?.file_path
    if (!meta?.ok || !filePath || filePath.includes('..')) return null

    const dlRes = await fetch(
      `https://api.telegram.org/file/bot${encodeURIComponent(botToken)}/${filePath}`,
      { signal: AbortSignal.timeout(15000) }
    )
    if (!dlRes.ok) return null

    const ab = await dlRes.arrayBuffer()
    if (ab.byteLength === 0 || ab.byteLength > MAX_TELEGRAM_PHOTO_BYTES) return null

    const buffer = Buffer.from(ab)
    const detected = detectImageMimeFromMagicBytes(buffer)
    if (!detected) return null
    return { buffer, mime: detected.mime, ext: detected.ext }
  } catch (err: unknown) {
    console.warn('[Telegram] 사진 다운로드 오류:', getErrorMessage(err))
    return null
  }
}

/**
 * Telegram Bot API Webhook 수신 엔드포인트 (POST /api/sync/telegram)
 * - /start <linkCode>: 사용자 계정과 Telegram chat_id 자동 연결
 * - 일반 텍스트: 지출 패턴이면 지출 이벤트로, 일반 글이면 메모(source='telegram')로 저장
 * - 위치 공유: 역지오코딩 후 방문 위치로 저장
 * - 사진: R2/S3 또는 로컬에 저장 후 타임라인 미디어 이벤트 + 사진 첨부
 */
export default defineEventHandler(async (event) => {
  const db = await getDb()
  const settingRows = await db.all<{ key: string, value: string }>(
    'SELECT key, value FROM settings WHERE key IN (\'telegram_bot_token\', \'telegram_webhook_secret\')'
  )
  const tgSettings: Record<string, string> = {}
  for (const r of settingRows) {
    tgSettings[r.key] = (r.value || '').trim()
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || tgSettings.telegram_bot_token || ''
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || tgSettings.telegram_webhook_secret || ''

  // 세션 없이 호출되는 공개 웹훅이므로 Secret 미설정 시에도 거부 (설정 화면의 웹훅 등록이 Secret을 자동 생성·저장)
  if (!webhookSecret) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Telegram Webhook Secret이 설정되지 않았습니다. 설정 화면에서 웹훅을 다시 등록해 주세요.'
    })
  }
  const headerSecret = getHeader(event, 'x-telegram-bot-api-secret-token')
  if (!verifyTelegramSecretToken(headerSecret, webhookSecret)) {
    throw createError({
      statusCode: 401,
      statusMessage: '유효하지 않은 Telegram Webhook Secret Token입니다.'
    })
  }

  const body = await readBody(event).catch(() => null)
  const msg = extractTelegramMessage(body)
  if (!msg) {
    return { ok: true, ignored: true }
  }

  // 1) /start <linkCode> 계정 연결 처리
  if (msg.kind === 'start') {
    if (!msg.linkCode) {
      await sendTelegramReply(
        botToken,
        msg.chatId,
        'GLog 설정 > 외부 데이터 연동 > 개인 메모 연동(Telegram)에서 [텔레그램 봇 열기] 버튼을 눌러 연결해 주세요.'
      )
      return { ok: true, action: 'start_no_code' }
    }

    const linkRow = await db.get<{ user_id: string, chat_id?: string | null }>(
      'SELECT user_id, chat_id FROM user_telegram_links WHERE link_code = ?',
      [msg.linkCode]
    )
    if (!linkRow) {
      await sendTelegramReply(botToken, msg.chatId, '연결 코드를 찾을 수 없습니다. GLog 설정 화면에서 다시 시도해 주세요.')
      return { ok: true, action: 'invalid_code' }
    }

    // 기존에 같은 chat_id가 다른 계정에 묶여있었다면 해제 후 현재 계정에 연결
    await db.run(
      'UPDATE user_telegram_links SET chat_id = NULL WHERE chat_id = ? AND user_id != ?',
      [msg.chatId, linkRow.user_id]
    )
    await db.run(
      `UPDATE user_telegram_links
       SET chat_id = ?, telegram_username = ?, telegram_first_name = ?, enabled = 1, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ?`,
      [msg.chatId, msg.senderUsername || null, msg.senderName || null, linkRow.user_id]
    )

    await sendTelegramReply(
      botToken,
      msg.chatId,
      '✅ GLog 개인 메모 연동이 완료되었습니다! 이제 텍스트 메모, 지출 내역, 사진, 위치를 보내면 자동으로 기록됩니다.'
    )
    return { ok: true, action: 'linked', userId: linkRow.user_id }
  }

  // 2) 연결된 사용자 조회
  const userLink = await db.get<{ user_id: string, enabled: number }>(
    'SELECT user_id, enabled FROM user_telegram_links WHERE chat_id = ?',
    [msg.chatId]
  )
  if (!userLink) {
    await sendTelegramReply(
      botToken,
      msg.chatId,
      '아직 GLog 계정이 연결되지 않았습니다. GLog 설정 > 외부 데이터 연동 > 개인 메모 연동에서 연결해 주세요.'
    )
    return { ok: true, skipped: 'unlinked' }
  }
  if (Number(userLink.enabled) !== 1) {
    return { ok: true, skipped: 'paused' }
  }

  const userId = userLink.user_id
  const eventId = `tg_${msg.chatId}_${msg.messageId || msg.updateId || randomUUID().slice(0, 8)}`

  // 3) 텍스트 메시지 (지출 vs 일반 메모)
  if (msg.kind === 'text' && msg.text) {
    const classified = classifyWhatsAppText(msg.text)
    if (classified.kind === 'expense') {
      const ingestRes = await ingestExpenseEvent(db, {
        rawText: msg.text,
        appName: 'Telegram',
        timestamp: msg.timestamp,
        userId
      })
      if (ingestRes.inserted) {
        await sendTelegramReply(
          botToken,
          msg.chatId,
          `💳 지출 기록 완료: ${ingestRes.parsed.title} (${ingestRes.parsed.amount.toLocaleString()}원)`
        )
      }
      return { ok: true, saved: ingestRes.inserted ? 1 : 0, kind: 'expense' }
    }

    // `[장소] 메모` · `메모 @장소` 형식이면 장소 이름을 따로 보관 (방문 노드 연결에 사용)
    const { place: placeHint, text: memoText } = parsePlaceTag(msg.text)
    const lines = memoText.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    const firstLine = lines[0] || memoText
    const title = firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine
    const description = lines.length > 1 ? lines.slice(1).join('\n') : (firstLine.length > 80 ? memoText : '')
    const metaJson = JSON.stringify({
      senderName: msg.senderName,
      senderUsername: msg.senderUsername,
      chatId: msg.chatId,
      telegramMessageId: msg.messageId,
      ...(placeHint ? { placeHint } : {})
    })

    const res = await db.run(
      `INSERT OR IGNORE INTO timeline_events (
        id, journal_date, timestamp, source, category, title, description, metadata_json, is_applied, user_id
      ) VALUES (?, ?, ?, 'telegram', 'memo', ?, ?, ?, 0, ?)`,
      [eventId, msg.dateStr, msg.timestamp, title, description, metaJson, userId]
    )
    if (res.changes > 0) {
      await tryAutoLinkNodes(db, [msg.dateStr], 'telegram')
      await sendTelegramReply(botToken, msg.chatId, `📝 메모 저장 완료: ${title}`)
    }
    return { ok: true, saved: res.changes > 0 ? 1 : 0, kind: 'memo' }
  }

  // 4) 위치 공유 메시지
  if (msg.kind === 'location' && msg.location) {
    const { lat, lng } = msg.location
    let title = `Telegram 위치 (${lat.toFixed(4)}, ${lng.toFixed(4)})`
    let address = ''
    try {
      const kakaoKey = await getKakaoApiKey(db)
      const geo = await reverseGeocode(lat, lng, kakaoKey, userId)
      if (geo?.title) title = geo.title
      if (geo?.address) address = geo.address
    } catch { /* fallback */ }

    const metaJson = JSON.stringify({
      senderName: msg.senderName,
      chatId: msg.chatId,
      telegramMessageId: msg.messageId
    })
    const res = await db.run(
      `INSERT OR IGNORE INTO timeline_events (
        id, journal_date, timestamp, source, category, title, description, lat, lng, metadata_json, is_applied, user_id
      ) VALUES (?, ?, ?, 'telegram', 'location', ?, ?, ?, ?, ?, 0, ?)`,
      [eventId, msg.dateStr, msg.timestamp, title, address, lat, lng, metaJson, userId]
    )
    if (res.changes > 0) {
      await sendTelegramReply(botToken, msg.chatId, `📍 위치 저장 완료: ${title}`)
    }
    return { ok: true, saved: res.changes > 0 ? 1 : 0, kind: 'location' }
  }

  // 5) 사진 메시지
  if (msg.kind === 'photo' && msg.photoFileId) {
    const caption = msg.text || ''
    const title = caption ? (caption.length > 80 ? `${caption.slice(0, 77)}...` : caption) : 'Telegram 사진 메모'
    const metaJson = JSON.stringify({
      senderName: msg.senderName,
      chatId: msg.chatId,
      telegramMessageId: msg.messageId
    })

    const evRes = await db.run(
      `INSERT OR IGNORE INTO timeline_events (
        id, journal_date, timestamp, source, category, title, description, metadata_json, is_applied, user_id
      ) VALUES (?, ?, ?, 'telegram', 'media', ?, ?, ?, 0, ?)`,
      [eventId, msg.dateStr, msg.timestamp, title, caption, metaJson, userId]
    )

    const downloaded = await downloadTelegramPhoto(botToken, msg.photoFileId)
    if (downloaded) {
      const photoId = randomUUID()
      const exif = downloaded.mime === 'image/jpeg'
        ? extractExifFromJpeg(downloaded.buffer)
        : { lat: null, lng: null, takenAt: null }
      const s3 = getS3Config()

      if (s3) {
        const userPrefix = await resolveUserS3PhotoPrefix(db, userId)
        const objectKey = buildPhotoObjectKey(photoId, msg.dateStr, downloaded.ext, userPrefix)
        await putS3Object(s3, objectKey, downloaded.buffer, downloaded.mime)
        await db.run(
          `INSERT INTO event_photos (
            id, event_id, journal_date, file_path, original_name, mime_type, file_size,
            lat, lng, taken_at, caption, storage_type, external_path, user_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 's3', ?, ?)`,
          [
            photoId,
            eventId,
            msg.dateStr,
            objectKey,
            `telegram_${msg.messageId || photoId.slice(0, 8)}.${downloaded.ext}`,
            downloaded.mime,
            downloaded.buffer.length,
            exif.lat,
            exif.lng,
            exif.takenAt || msg.timestamp,
            caption,
            `s3://${s3.bucket}/${objectKey}`,
            userId
          ]
        )
      } else if (!isVercelEnvironment()) {
        const relPath = savePhotoBuffer(photoId, msg.dateStr, downloaded.ext, downloaded.buffer)
        await db.run(
          `INSERT INTO event_photos (
            id, event_id, journal_date, file_path, original_name, mime_type, file_size,
            lat, lng, taken_at, caption, storage_type, user_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'local_upload', ?)`,
          [
            photoId,
            eventId,
            msg.dateStr,
            relPath,
            `telegram_${msg.messageId || photoId.slice(0, 8)}.${downloaded.ext}`,
            downloaded.mime,
            downloaded.buffer.length,
            exif.lat,
            exif.lng,
            exif.takenAt || msg.timestamp,
            caption,
            userId
          ]
        )
      }
    }

    if (evRes.changes > 0) {
      await sendTelegramReply(botToken, msg.chatId, `📷 사진 메모 저장 완료: ${title}`)
    }
    return { ok: true, saved: evRes.changes > 0 ? 1 : 0, kind: 'photo' }
  }

  return { ok: true, ignored: true }
})

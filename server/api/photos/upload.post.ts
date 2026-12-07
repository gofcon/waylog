import { randomUUID } from 'node:crypto';
import { getDb } from '../../utils/db';
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from '../../utils/exifParser';
import { matchPhotoToEvent, type PhotoMatchEventCandidate } from '../../utils/photoMatcher';
import { savePhotoBuffer } from '../../utils/photoStorage';
import { toKstLocalIso } from '#shared/utils/date';

const MAX_PHOTO_SIZE_BYTES = 15 * 1024 * 1024; // 15MB
const MAX_FILES_PER_REQUEST = 30;

export default defineEventHandler(async (event) => {
  const parts = await readMultipartFormData(event);
  if (!parts || parts.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '업로드할 사진 파일이 없습니다.'
    });
  }

  let directEventId = '';
  let preferredDate = '';
  let caption = '';
  let lastModifiedMap: Record<string, number> = {};
  const fileParts: { filename: string; data: Buffer }[] = [];

  for (const part of parts) {
    if (part.filename && part.data) {
      fileParts.push({
        filename: part.filename,
        data: part.data
      });
    } else if (part.name && part.data) {
      const val = part.data.toString('utf8').trim();
      if (part.name === 'eventId') directEventId = val;
      else if (part.name === 'date') preferredDate = val;
      else if (part.name === 'caption') caption = val.slice(0, 300);
      else if (part.name === 'lastModifiedMap') {
        try {
          const parsed = JSON.parse(val);
          if (parsed && typeof parsed === 'object') lastModifiedMap = parsed;
        } catch {}
      }
    }
  }

  if (fileParts.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '이미지 파일을 1개 이상 선택해주세요.'
    });
  }
  if (fileParts.length > MAX_FILES_PER_REQUEST) {
    throw createError({
      statusCode: 400,
      statusMessage: `한 번에 최대 ${MAX_FILES_PER_REQUEST}장까지 업로드할 수 있습니다.`
    });
  }

  const db = getDb();

  // 직접 첨부 모드인 경우 대상 이벤트 유효성 확인
  let directEvent: {
    id: string;
    journal_date: string;
    title: string;
    custom_title?: string | null;
    lat?: number | null;
    lng?: number | null;
  } | null = null;

  if (directEventId) {
    directEvent = db.prepare(`
      SELECT id, journal_date, title, custom_title, lat, lng
      FROM timeline_events
      WHERE id = ?
    `).get(directEventId) as any;

    if (!directEvent) {
      throw createError({
        statusCode: 404,
        statusMessage: '사진을 첨부할 타임라인 이벤트를 찾을 수 없습니다.'
      });
    }
  }

  const insertPhotoStmt = db.prepare(`
    INSERT INTO event_photos (
      id, event_id, journal_date, file_path, original_name, mime_type, file_size, lat, lng, taken_at, caption
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // 날짜별 후보 이벤트 캐시 (일괄 업로드 시 반복 쿼리 방지)
  const candidateCache = new Map<string, PhotoMatchEventCandidate[]>();
  const getCandidatesForDate = (dateStr: string): PhotoMatchEventCandidate[] => {
    if (!dateStr) return [];
    if (candidateCache.has(dateStr)) return candidateCache.get(dateStr)!;

    const rows = db.prepare(`
      SELECT
        e.id, e.journal_date, e.timestamp, e.title, e.custom_title,
        e.lat, e.lng, e.metadata_json, e.source, e.category,
        (
          SELECT COALESCE(lc.radius, 30)
          FROM location_cache lc
          WHERE e.lat IS NOT NULL AND e.lng IS NOT NULL
            AND lc.coord_key = (printf('%.4f', e.lat) || ',' || printf('%.4f', e.lng))
          LIMIT 1
        ) as radius
      FROM timeline_events e
      WHERE e.journal_date = ?
        AND (e.is_hidden IS NULL OR e.is_hidden = 0)
        AND e.source IN ('owntracks', 'timeline', 'manual')
      ORDER BY e.timestamp ASC
    `).all(dateStr) as PhotoMatchEventCandidate[];

    candidateCache.set(dateStr, rows);
    return rows;
  };

  const attached: any[] = [];
  const unmatched: any[] = [];
  const errors: { fileName: string; message: string }[] = [];

  for (const file of fileParts) {
    if (file.data.length > MAX_PHOTO_SIZE_BYTES) {
      errors.push({ fileName: file.filename, message: '파일 크기가 15MB를 초과합니다.' });
      continue;
    }

    const detected = detectImageMimeFromMagicBytes(file.data);
    if (!detected) {
      errors.push({ fileName: file.filename, message: '지원하지 않는 이미지 형식입니다. (JPG, PNG, WebP, GIF 지원)' });
      continue;
    }

    const exif = detected.mime === 'image/jpeg'
      ? extractExifFromJpeg(file.data)
      : { lat: null, lng: null, takenAt: null };

    const clientMs = lastModifiedMap[file.filename];
    const fallbackTakenAt = !exif.takenAt && typeof clientMs === 'number' && Number.isFinite(clientMs) && clientMs > 0
      ? toKstLocalIso(clientMs)
      : null;
    const effectiveTakenAt = exif.takenAt || fallbackTakenAt;

    if (directEvent) {
      const photoId = randomUUID();
      const relPath = savePhotoBuffer(photoId, directEvent.journal_date, detected.ext, file.data);
      const lat = exif.lat ?? directEvent.lat ?? null;
      const lng = exif.lng ?? directEvent.lng ?? null;

      insertPhotoStmt.run(
        photoId,
        directEvent.id,
        directEvent.journal_date,
        relPath,
        file.filename.slice(0, 255),
        detected.mime,
        file.data.length,
        lat,
        lng,
        effectiveTakenAt,
        caption
      );

      attached.push({
        fileName: file.filename,
        eventId: directEvent.id,
        eventTitle: directEvent.custom_title || directEvent.title,
        journalDate: directEvent.journal_date,
        matchReason: 'direct',
        distanceMeters: null,
        photo: {
          id: photoId,
          event_id: directEvent.id,
          journal_date: directEvent.journal_date,
          url: `/api/photos/${photoId}`,
          original_name: file.filename.slice(0, 255),
          mime_type: detected.mime,
          file_size: file.data.length,
          lat,
          lng,
          taken_at: effectiveTakenAt,
          caption
        }
      });
      continue;
    }

    // EXIF 기반 자동 매칭 모드
    const candidateDates = Array.from(
      new Set(
        [
          exif.takenAt ? exif.takenAt.slice(0, 10) : '',
          preferredDate,
          fallbackTakenAt ? fallbackTakenAt.slice(0, 10) : ''
        ].filter(Boolean)
      )
    );

    const candidates: PhotoMatchEventCandidate[] = [];
    for (const d of candidateDates) {
      candidates.push(...getCandidatesForDate(d));
    }

    const match = matchPhotoToEvent(candidates, {
      lat: exif.lat,
      lng: exif.lng,
      takenAt: effectiveTakenAt,
      preferredDate: preferredDate || candidateDates[0] || null
    });

    if (!match) {
      unmatched.push({
        fileName: file.filename,
        lat: exif.lat,
        lng: exif.lng,
        takenAt: effectiveTakenAt,
        hasGps: exif.lat !== null && exif.lng !== null,
        reason: exif.lat === null && !effectiveTakenAt
          ? '사진에 GPS·촬영시각(EXIF) 정보가 없어 자동 매칭하지 못했습니다.'
          : '해당 날짜·반경 내 일치하는 방문 장소를 찾지 못했습니다. 아래에서 장소를 직접 선택해 첨부하세요.'
      });
      continue;
    }

    const photoId = randomUUID();
    const relPath = savePhotoBuffer(photoId, match.event.journal_date, detected.ext, file.data);
    const lat = exif.lat ?? match.event.lat ?? null;
    const lng = exif.lng ?? match.event.lng ?? null;

    insertPhotoStmt.run(
      photoId,
      match.event.id,
      match.event.journal_date,
      relPath,
      file.filename.slice(0, 255),
      detected.mime,
      file.data.length,
      lat,
      lng,
      effectiveTakenAt,
      caption
    );

    attached.push({
      fileName: file.filename,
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
        url: `/api/photos/${photoId}`,
        original_name: file.filename.slice(0, 255),
        mime_type: detected.mime,
        file_size: file.data.length,
        lat,
        lng,
        taken_at: effectiveTakenAt,
        caption
      }
    });
  }

  return {
    success: true,
    attachedCount: attached.length,
    unmatchedCount: unmatched.length,
    errorCount: errors.length,
    attached,
    unmatched,
    errors,
    message: directEvent
      ? `${attached.length}장의 사진이 "${directEvent.custom_title || directEvent.title}"에 첨부되었습니다.`
      : `총 ${fileParts.length}장 중 ${attached.length}장 자동 첨부 완료${unmatched.length > 0 ? ` (미매칭 ${unmatched.length}장)` : ''}`
  };
});

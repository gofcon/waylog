export interface ExifMetadata {
  lat: number | null;
  lng: number | null;
  takenAt: string | null;
}

export interface DetectedImageType {
  mime: string;
  ext: string;
}

export function detectImageMimeFromMagicBytes(buf: Buffer): DetectedImageType | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  // GIF: GIF87a / GIF89a
  const gifHeader = buf.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return { mime: 'image/gif', ext: 'gif' };
  }

  return null;
}

function readU16(buf: Buffer, offset: number, littleEndian: boolean): number {
  return littleEndian ? buf.readUInt16LE(offset) : buf.readUInt16BE(offset);
}

function readU32(buf: Buffer, offset: number, littleEndian: boolean): number {
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
}

function readAsciiTag(
  buf: Buffer,
  tiffStart: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean
): string {
  if (count <= 0) return '';
  let dataStart: number;
  if (count <= 4) {
    dataStart = entryOffset + 8;
  } else {
    const relOffset = readU32(buf, entryOffset + 8, littleEndian);
    dataStart = tiffStart + relOffset;
  }
  if (dataStart < 0 || dataStart + count > buf.length) return '';
  return buf
    .subarray(dataStart, dataStart + count)
    .toString('ascii')
    .replace(/\0+$/, '')
    .trim();
}

function readGpsDmsRationals(
  buf: Buffer,
  tiffStart: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean
): number | null {
  if (count < 3) return null;
  const relOffset = readU32(buf, entryOffset + 8, littleEndian);
  const dataStart = tiffStart + relOffset;
  if (dataStart < 0 || dataStart + 24 > buf.length) return null;

  const vals: number[] = [];
  for (let i = 0; i < 3; i++) {
    const num = readU32(buf, dataStart + i * 8, littleEndian);
    const den = readU32(buf, dataStart + i * 8 + 4, littleEndian);
    if (den === 0) return null;
    vals.push(num / den);
  }
  return vals[0] + vals[1] / 60 + vals[2] / 3600;
}

function normalizeExifDateTime(raw: string): string | null {
  // EXIF format: "YYYY:MM:DD HH:MM:SS"
  const m = raw.match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
}

/**
 * 순수 Node Buffer 기반 JPEG EXIF 파서 (GPS 위도·경도 + 촬영 시각 DateTimeOriginal 추출)
 * 외부 패키지 없이 동작하며, 비-JPEG이거나 EXIF가 없으면 null 필드를 안전하게 반환
 */
export function extractExifFromJpeg(buf: Buffer): ExifMetadata {
  const empty: ExifMetadata = { lat: null, lng: null, takenAt: null };
  if (!buf || buf.length < 16 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    return empty;
  }

  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1];

    // SOS (Start of Scan) or EOI -> stop scanning headers
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }

    const segmentLen = buf.readUInt16BE(offset + 2);
    if (segmentLen < 2 || offset + 2 + segmentLen > buf.length) break;

    if (marker === 0xe1) {
      const app1Start = offset + 4;
      if (
        app1Start + 14 <= buf.length &&
        buf.subarray(app1Start, app1Start + 6).toString('ascii') === 'Exif\0\0'
      ) {
        try {
          return parseTiffExif(buf, app1Start + 6);
        } catch {
          return empty;
        }
      }
    }

    offset += 2 + segmentLen;
  }

  return empty;
}

function parseTiffExif(buf: Buffer, tiffStart: number): ExifMetadata {
  const byteOrder = buf.subarray(tiffStart, tiffStart + 2).toString('ascii');
  const littleEndian = byteOrder === 'II';
  if (!littleEndian && byteOrder !== 'MM') {
    return { lat: null, lng: null, takenAt: null };
  }

  const magic = readU16(buf, tiffStart + 2, littleEndian);
  if (magic !== 0x002a) {
    return { lat: null, lng: null, takenAt: null };
  }

  const ifd0Offset = readU32(buf, tiffStart + 4, littleEndian);
  const ifd0Pos = tiffStart + ifd0Offset;
  if (ifd0Pos + 2 > buf.length) {
    return { lat: null, lng: null, takenAt: null };
  }

  let exifIfdOffset: number | null = null;
  let gpsIfdOffset: number | null = null;
  let fallbackDateTime: string | null = null;

  const numIfd0 = readU16(buf, ifd0Pos, littleEndian);
  for (let i = 0; i < numIfd0; i++) {
    const entry = ifd0Pos + 2 + i * 12;
    if (entry + 12 > buf.length) break;
    const tag = readU16(buf, entry, littleEndian);
    const count = readU32(buf, entry + 4, littleEndian);

    if (tag === 0x0132) {
      fallbackDateTime = normalizeExifDateTime(readAsciiTag(buf, tiffStart, entry, count, littleEndian));
    } else if (tag === 0x8769) {
      exifIfdOffset = readU32(buf, entry + 8, littleEndian);
    } else if (tag === 0x8825) {
      gpsIfdOffset = readU32(buf, entry + 8, littleEndian);
    }
  }

  let takenAt: string | null = null;
  if (exifIfdOffset !== null) {
    const exifPos = tiffStart + exifIfdOffset;
    if (exifPos + 2 <= buf.length) {
      const numExif = readU16(buf, exifPos, littleEndian);
      for (let i = 0; i < numExif; i++) {
        const entry = exifPos + 2 + i * 12;
        if (entry + 12 > buf.length) break;
        const tag = readU16(buf, entry, littleEndian);
        const count = readU32(buf, entry + 4, littleEndian);
        if (tag === 0x9003) {
          takenAt = normalizeExifDateTime(readAsciiTag(buf, tiffStart, entry, count, littleEndian));
          if (takenAt) break;
        } else if (tag === 0x9004 && !takenAt) {
          takenAt = normalizeExifDateTime(readAsciiTag(buf, tiffStart, entry, count, littleEndian));
        }
      }
    }
  }

  let lat: number | null = null;
  let lng: number | null = null;
  if (gpsIfdOffset !== null) {
    const gpsPos = tiffStart + gpsIfdOffset;
    if (gpsPos + 2 <= buf.length) {
      let latRef = 'N';
      let lngRef = 'E';
      let rawLat: number | null = null;
      let rawLng: number | null = null;

      const numGps = readU16(buf, gpsPos, littleEndian);
      for (let i = 0; i < numGps; i++) {
        const entry = gpsPos + 2 + i * 12;
        if (entry + 12 > buf.length) break;
        const tag = readU16(buf, entry, littleEndian);
        const count = readU32(buf, entry + 4, littleEndian);

        if (tag === 0x0001) {
          latRef = readAsciiTag(buf, tiffStart, entry, count, littleEndian).toUpperCase() || 'N';
        } else if (tag === 0x0002) {
          rawLat = readGpsDmsRationals(buf, tiffStart, entry, count, littleEndian);
        } else if (tag === 0x0003) {
          lngRef = readAsciiTag(buf, tiffStart, entry, count, littleEndian).toUpperCase() || 'E';
        } else if (tag === 0x0004) {
          rawLng = readGpsDmsRationals(buf, tiffStart, entry, count, littleEndian);
        }
      }

      if (rawLat !== null && rawLng !== null) {
        const signedLat = latRef === 'S' ? -rawLat : rawLat;
        const signedLng = lngRef === 'W' ? -rawLng : rawLng;
        if (
          Math.abs(signedLat) <= 90 &&
          Math.abs(signedLng) <= 180 &&
          !(signedLat === 0 && signedLng === 0)
        ) {
          lat = Number(signedLat.toFixed(7));
          lng = Number(signedLng.toFixed(7));
        }
      }
    }
  }

  return {
    lat,
    lng,
    takenAt: takenAt || fallbackDateTime
  };
}

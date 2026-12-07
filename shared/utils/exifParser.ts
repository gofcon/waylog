export interface ExifMetadata {
  lat: number | null;
  lng: number | null;
  takenAt: string | null;
}

export interface DetectedImageType {
  mime: string;
  ext: string;
}

function asciiAt(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]!);
  }
  return out;
}

export function detectImageMimeFromBytes(bytes: Uint8Array): DetectedImageType | null {
  if (!bytes || bytes.length < 12) return null;

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  const gif = asciiAt(bytes, 0, 6);
  if (gif === 'GIF87a' || gif === 'GIF89a') {
    return { mime: 'image/gif', ext: 'gif' };
  }
  return null;
}

function normalizeExifDateTime(raw: string): string | null {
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
 * 브라우저 & Node.js 공용 순수 Uint8Array JPEG EXIF 파서 (GPS 위도·경도 + 촬영 시각 추출)
 * Vercel Pre-signed S3 직접 업로드 시 클라이언트에서 앞 128KB만으로 EXIF를 즉시 추출할 수 있음
 */
export function extractExifFromJpegBytes(bytes: Uint8Array): ExifMetadata {
  const empty: ExifMetadata = { lat: null, lng: null, takenAt: null };
  if (!bytes || bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return empty;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1]!;

    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }

    const segmentLen = view.getUint16(offset + 2, false);
    if (segmentLen < 2 || offset + 2 + segmentLen > bytes.length) break;

    if (marker === 0xe1) {
      const app1Start = offset + 4;
      if (app1Start + 14 <= bytes.length && asciiAt(bytes, app1Start, 6) === 'Exif\0\0') {
        try {
          return parseTiffExif(bytes, view, app1Start + 6);
        } catch {
          return empty;
        }
      }
    }

    offset += 2 + segmentLen;
  }

  return empty;
}

function readAsciiTag(
  bytes: Uint8Array,
  view: DataView,
  tiffStart: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean
): string {
  if (count <= 0) return '';
  const dataStart = count <= 4
    ? entryOffset + 8
    : tiffStart + view.getUint32(entryOffset + 8, littleEndian);
  if (dataStart < 0 || dataStart + count > bytes.length) return '';
  return asciiAt(bytes, dataStart, count).replace(/\0+$/, '').trim();
}

function readGpsDmsRationals(
  bytes: Uint8Array,
  view: DataView,
  tiffStart: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean
): number | null {
  if (count < 3) return null;
  const dataStart = tiffStart + view.getUint32(entryOffset + 8, littleEndian);
  if (dataStart < 0 || dataStart + 24 > bytes.length) return null;

  const vals: number[] = [];
  for (let i = 0; i < 3; i++) {
    const num = view.getUint32(dataStart + i * 8, littleEndian);
    const den = view.getUint32(dataStart + i * 8 + 4, littleEndian);
    if (den === 0) return null;
    vals.push(num / den);
  }
  return vals[0]! + vals[1]! / 60 + vals[2]! / 3600;
}

function parseTiffExif(bytes: Uint8Array, view: DataView, tiffStart: number): ExifMetadata {
  const byteOrder = asciiAt(bytes, tiffStart, 2);
  const littleEndian = byteOrder === 'II';
  if (!littleEndian && byteOrder !== 'MM') {
    return { lat: null, lng: null, takenAt: null };
  }

  if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) {
    return { lat: null, lng: null, takenAt: null };
  }

  const ifd0Pos = tiffStart + view.getUint32(tiffStart + 4, littleEndian);
  if (ifd0Pos + 2 > bytes.length) {
    return { lat: null, lng: null, takenAt: null };
  }

  let exifIfdOffset: number | null = null;
  let gpsIfdOffset: number | null = null;
  let fallbackDateTime: string | null = null;

  const numIfd0 = view.getUint16(ifd0Pos, littleEndian);
  for (let i = 0; i < numIfd0; i++) {
    const entry = ifd0Pos + 2 + i * 12;
    if (entry + 12 > bytes.length) break;
    const tag = view.getUint16(entry, littleEndian);
    const count = view.getUint32(entry + 4, littleEndian);

    if (tag === 0x0132) {
      fallbackDateTime = normalizeExifDateTime(readAsciiTag(bytes, view, tiffStart, entry, count, littleEndian));
    } else if (tag === 0x8769) {
      exifIfdOffset = view.getUint32(entry + 8, littleEndian);
    } else if (tag === 0x8825) {
      gpsIfdOffset = view.getUint32(entry + 8, littleEndian);
    }
  }

  let takenAt: string | null = null;
  if (exifIfdOffset !== null) {
    const exifPos = tiffStart + exifIfdOffset;
    if (exifPos + 2 <= bytes.length) {
      const numExif = view.getUint16(exifPos, littleEndian);
      for (let i = 0; i < numExif; i++) {
        const entry = exifPos + 2 + i * 12;
        if (entry + 12 > bytes.length) break;
        const tag = view.getUint16(entry, littleEndian);
        const count = view.getUint32(entry + 4, littleEndian);
        if (tag === 0x9003) {
          takenAt = normalizeExifDateTime(readAsciiTag(bytes, view, tiffStart, entry, count, littleEndian));
          if (takenAt) break;
        } else if (tag === 0x9004 && !takenAt) {
          takenAt = normalizeExifDateTime(readAsciiTag(bytes, view, tiffStart, entry, count, littleEndian));
        }
      }
    }
  }

  let lat: number | null = null;
  let lng: number | null = null;
  if (gpsIfdOffset !== null) {
    const gpsPos = tiffStart + gpsIfdOffset;
    if (gpsPos + 2 <= bytes.length) {
      let latRef = 'N';
      let lngRef = 'E';
      let rawLat: number | null = null;
      let rawLng: number | null = null;

      const numGps = view.getUint16(gpsPos, littleEndian);
      for (let i = 0; i < numGps; i++) {
        const entry = gpsPos + 2 + i * 12;
        if (entry + 12 > bytes.length) break;
        const tag = view.getUint16(entry, littleEndian);
        const count = view.getUint32(entry + 4, littleEndian);

        if (tag === 0x0001) {
          latRef = readAsciiTag(bytes, view, tiffStart, entry, count, littleEndian).toUpperCase() || 'N';
        } else if (tag === 0x0002) {
          rawLat = readGpsDmsRationals(bytes, view, tiffStart, entry, count, littleEndian);
        } else if (tag === 0x0003) {
          lngRef = readAsciiTag(bytes, view, tiffStart, entry, count, littleEndian).toUpperCase() || 'E';
        } else if (tag === 0x0004) {
          rawLng = readGpsDmsRationals(bytes, view, tiffStart, entry, count, littleEndian);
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

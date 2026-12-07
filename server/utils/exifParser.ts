import {
  detectImageMimeFromBytes,
  extractExifFromJpegBytes,
  type DetectedImageType,
  type ExifMetadata
} from '../../shared/utils/exifParser.ts';

export function detectImageMimeFromMagicBytes(buf: Buffer): DetectedImageType | null {
  return detectImageMimeFromBytes(buf);
}

export function extractExifFromJpeg(buf: Buffer): ExifMetadata {
  return extractExifFromJpegBytes(buf);
}

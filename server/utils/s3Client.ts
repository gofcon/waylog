import { createHash, createHmac } from 'node:crypto';

export interface S3Config {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl?: string;
}

export function getS3Config(): S3Config | null {
  const endpoint = (process.env.S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = (process.env.S3_BUCKET || '').trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || '').trim();

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    endpoint,
    bucket,
    region: (process.env.S3_REGION || 'auto').trim() || 'auto',
    accessKeyId,
    secretAccessKey,
    publicBaseUrl: (process.env.S3_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '') || undefined
  };
}

export function isS3Configured(): boolean {
  return getS3Config() !== null;
}

function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) =>
    '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

function encodeS3Key(key: string): string {
  return key
    .replace(/^\/+/, '')
    .split('/')
    .map(seg => encodeRfc3986(seg))
    .join('/');
}

function formatAmzDates(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso, // YYYYMMDDTHHMMSSZ
    dateStamp: iso.slice(0, 8) // YYYYMMDD
  };
}

/**
 * AWS Signature Version 4 Pre-signed URL 생성 (Cloudflare R2 / OCI Object Storage / AWS S3 / MinIO 호환)
 */
export function presignS3Url(
  cfg: S3Config,
  method: 'GET' | 'PUT' | 'DELETE',
  key: string,
  options?: { expiresIn?: number; now?: Date }
): string {
  const expiresIn = Math.max(60, Math.min(604800, Math.round(options?.expiresIn ?? 3600)));
  const { amzDate, dateStamp } = formatAmzDates(options?.now ?? new Date());

  const endpointUrl = new URL(cfg.endpoint);
  const encodedBucket = encodeRfc3986(cfg.bucket);
  const encodedKey = encodeS3Key(key);
  const basePath = endpointUrl.pathname.replace(/\/+$/, '');
  const canonicalUri = `${basePath}/${encodedBucket}/${encodedKey}`;
  const host = endpointUrl.host;

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const credential = `${cfg.accessKeyId}/${credentialScope}`;

  const queryParams: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', credential],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresIn)],
    ['X-Amz-SignedHeaders', 'host']
  ];
  queryParams.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = 'host';
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return `${endpointUrl.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export function getS3ObjectReadUrl(cfg: S3Config, key: string, expiresIn = 3600): string {
  const encodedKey = encodeS3Key(key);
  if (cfg.publicBaseUrl) {
    return `${cfg.publicBaseUrl}/${encodedKey}`;
  }
  return presignS3Url(cfg, 'GET', key, { expiresIn });
}

export async function putS3Object(
  cfg: S3Config,
  key: string,
  body: Buffer | Uint8Array,
  contentType: string
): Promise<void> {
  const url = presignS3Url(cfg, 'PUT', key, { expiresIn: 300 });
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType
    },
    body: body as any
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`S3 업로드 실패 (${res.status}): ${text.slice(0, 200)}`);
  }
}

export async function getS3ObjectText(
  cfg: S3Config,
  key: string
): Promise<{ text: string; sizeBytes: number; lastModified: string | null }> {
  const url = presignS3Url(cfg, 'GET', key, { expiresIn: 300 });
  const res = await fetch(url, { method: 'GET' });
  if (res.status === 404) {
    throw createError({
      statusCode: 404,
      statusMessage: `스토리지 버킷(${cfg.bucket})에서 파일을 찾을 수 없습니다: ${key}`
    });
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw createError({
      statusCode: 502,
      statusMessage: `스토리지 파일 조회 실패 (${res.status}): ${errText.slice(0, 200)}`
    });
  }
  const text = await res.text();
  const contentLength = Number(res.headers.get('content-length'));
  return {
    text,
    sizeBytes: Number.isFinite(contentLength) && contentLength > 0 ? contentLength : Buffer.byteLength(text, 'utf8'),
    lastModified: res.headers.get('last-modified')
  };
}

export async function deleteS3Object(cfg: S3Config, key: string): Promise<void> {
  const url = presignS3Url(cfg, 'DELETE', key, { expiresIn: 300 });
  const res = await fetch(url, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) {
    const text = await res.text().catch(() => '');
    throw new Error(`S3 삭제 실패 (${res.status}): ${text.slice(0, 200)}`);
  }
}

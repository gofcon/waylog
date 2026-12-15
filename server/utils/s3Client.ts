import { createHash, createHmac } from 'node:crypto'

export interface S3Config {
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  publicBaseUrl?: string
}

export function getS3Config(): S3Config | null {
  const endpoint = (process.env.S3_ENDPOINT || '').trim().replace(/\/+$/, '')
  const bucket = (process.env.S3_BUCKET || '').trim()
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || '').trim()
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || '').trim()

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null
  }

  const rawPublicBase = (process.env.S3_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '')
  const publicBaseUrl = rawPublicBase && !/\/\/(?:[^/]+\.)?example\.com(?:\/|$)/i.test(rawPublicBase)
    ? rawPublicBase
    : undefined

  return {
    endpoint,
    bucket,
    region: (process.env.S3_REGION || 'auto').trim() || 'auto',
    accessKeyId,
    secretAccessKey,
    publicBaseUrl
  }
}

export function isS3Configured(): boolean {
  return getS3Config() !== null
}

function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest()
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, c =>
    '%' + c.charCodeAt(0).toString(16).toUpperCase()
  )
}

function encodeS3Key(key: string): string {
  return key
    .replace(/^\/+/, '')
    .split('/')
    .map(seg => encodeRfc3986(seg))
    .join('/')
}

function formatAmzDates(date: Date): { amzDate: string, dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '')
  return {
    amzDate: iso, // YYYYMMDDTHHMMSSZ
    dateStamp: iso.slice(0, 8) // YYYYMMDD
  }
}

export function inferImageContentTypeFromKey(key: string): string | undefined {
  const lower = String(key || '').toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  return undefined
}

/**
 * AWS Signature Version 4 Pre-signed URL 생성 (Cloudflare R2 / OCI Object Storage / AWS S3 / MinIO 호환)
 */
export function presignS3Url(
  cfg: S3Config,
  method: 'GET' | 'PUT' | 'DELETE',
  key: string,
  options?: { expiresIn?: number, now?: Date, responseContentType?: string }
): string {
  const expiresIn = Math.max(60, Math.min(604800, Math.round(options?.expiresIn ?? 3600)))
  const { amzDate, dateStamp } = formatAmzDates(options?.now ?? new Date())

  const endpointUrl = new URL(cfg.endpoint)
  const encodedBucket = encodeRfc3986(cfg.bucket)
  const encodedKey = encodeS3Key(key)
  const basePath = endpointUrl.pathname.replace(/\/+$/, '')
  const canonicalUri = `${basePath}/${encodedBucket}/${encodedKey}`
  const host = endpointUrl.host

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`
  const credential = `${cfg.accessKeyId}/${credentialScope}`

  const queryParams: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', credential],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresIn)],
    ['X-Amz-SignedHeaders', 'host']
  ]
  if (method === 'GET' && options?.responseContentType) {
    queryParams.push(['response-content-type', options.responseContentType])
  }
  queryParams.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&')

  const canonicalHeaders = `host:${host}\n`
  const signedHeaders = 'host'
  const payloadHash = 'UNSIGNED-PAYLOAD'

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n')

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n')

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, cfg.region)
  const kService = hmacSha256(kRegion, 's3')
  const kSigning = hmacSha256(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex')

  return `${endpointUrl.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

export function getS3ObjectReadUrl(cfg: S3Config, key: string, expiresIn = 3600): string {
  const encodedKey = encodeS3Key(key)
  if (cfg.publicBaseUrl) {
    return `${cfg.publicBaseUrl}/${encodedKey}`
  }
  const responseContentType = inferImageContentTypeFromKey(key)
  return presignS3Url(cfg, 'GET', key, { expiresIn, responseContentType })
}

export async function putS3Object(
  cfg: S3Config,
  key: string,
  body: Buffer | Uint8Array,
  contentType: string
): Promise<void> {
  const url = presignS3Url(cfg, 'PUT', key, { expiresIn: 300 })
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType
    },
    body: body as BodyInit
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`S3 업로드 실패 (${res.status}): ${text.slice(0, 200)}`)
  }
}

export async function getS3ObjectText(
  cfg: S3Config,
  key: string
): Promise<{ text: string, sizeBytes: number, lastModified: string | null }> {
  const url = presignS3Url(cfg, 'GET', key, { expiresIn: 300 })
  const res = await fetch(url, { method: 'GET' })
  if (res.status === 404) {
    throw createError({
      statusCode: 404,
      statusMessage: `스토리지 버킷(${cfg.bucket})에서 파일을 찾을 수 없습니다: ${key}`
    })
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw createError({
      statusCode: 502,
      statusMessage: `스토리지 파일 조회 실패 (${res.status}): ${errText.slice(0, 200)}`
    })
  }
  const text = await res.text()
  const contentLength = Number(res.headers.get('content-length'))
  return {
    text,
    sizeBytes: Number.isFinite(contentLength) && contentLength > 0 ? contentLength : Buffer.byteLength(text, 'utf8'),
    lastModified: res.headers.get('last-modified')
  }
}

export interface S3ListedObject {
  key: string
  size: number
  lastModified: string | null
}

export interface S3ListObjectsResult {
  objects: S3ListedObject[]
  truncated: boolean
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, '\'')
    .replace(/&#39;/g, '\'')
}

/**
 * S3 ListObjectsV2 XML 응답 파서 (Cloudflare R2 / AWS S3 / OCI Object Storage 호환)
 */
export function parseS3ListObjectsXml(xml: string): {
  objects: S3ListedObject[]
  isTruncated: boolean
  nextContinuationToken: string | null
} {
  const objects: S3ListedObject[] = []
  const contentsRe = /<Contents>([\s\S]*?)<\/Contents>/g
  let match: RegExpExecArray | null

  while ((match = contentsRe.exec(xml)) !== null) {
    const block = match[1] || ''
    const keyMatch = block.match(/<Key>([\s\S]*?)<\/Key>/)
    if (!keyMatch?.[1]) continue
    const sizeMatch = block.match(/<Size>(\d+)<\/Size>/)
    const modMatch = block.match(/<LastModified>([\s\S]*?)<\/LastModified>/)

    objects.push({
      key: decodeXmlEntities(keyMatch[1].trim()),
      size: sizeMatch ? Number(sizeMatch[1]) : 0,
      lastModified: modMatch?.[1] ? decodeXmlEntities(modMatch[1].trim()) : null
    })
  }

  const truncatedMatch = xml.match(/<IsTruncated>(true|false)<\/IsTruncated>/i)
  const isTruncated = truncatedMatch?.[1]?.toLowerCase() === 'true'
  const tokenMatch = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)
  const nextContinuationToken = tokenMatch?.[1] ? decodeXmlEntities(tokenMatch[1].trim()) : null

  return { objects, isTruncated, nextContinuationToken }
}

/**
 * AWS SigV4 서명된 S3 ListObjectsV2 요청 URL 생성
 */
export function presignS3ListUrl(
  cfg: S3Config,
  params: { prefix: string, maxKeys?: number, continuationToken?: string | null },
  options?: { expiresIn?: number, now?: Date }
): string {
  const expiresIn = Math.max(60, Math.min(3600, Math.round(options?.expiresIn ?? 300)))
  const { amzDate, dateStamp } = formatAmzDates(options?.now ?? new Date())

  const endpointUrl = new URL(cfg.endpoint)
  const encodedBucket = encodeRfc3986(cfg.bucket)
  const basePath = endpointUrl.pathname.replace(/\/+$/, '')
  const canonicalUri = `${basePath}/${encodedBucket}`
  const host = endpointUrl.host

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`
  const credential = `${cfg.accessKeyId}/${credentialScope}`

  const queryParams: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', credential],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresIn)],
    ['X-Amz-SignedHeaders', 'host'],
    ['list-type', '2'],
    ['max-keys', String(Math.max(1, Math.min(1000, Math.round(params.maxKeys ?? 500))))],
    ['prefix', params.prefix.replace(/^\/+/, '')]
  ]
  if (params.continuationToken) {
    queryParams.push(['continuation-token', params.continuationToken])
  }
  queryParams.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&')

  const canonicalHeaders = `host:${host}\n`
  const signedHeaders = 'host'
  const payloadHash = 'UNSIGNED-PAYLOAD'

  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n')

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n')

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, cfg.region)
  const kService = hmacSha256(kRegion, 's3')
  const kSigning = hmacSha256(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex')

  return `${endpointUrl.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

/**
 * 특정 prefix 아래의 S3/R2 객체 목록 조회 (페이지네이션 지원)
 */
export async function listS3Objects(
  cfg: S3Config,
  prefix: string,
  options?: { maxObjects?: number }
): Promise<S3ListObjectsResult> {
  const maxObjects = Math.max(1, Math.min(2000, Math.round(options?.maxObjects ?? 500)))
  const normalizedPrefix = prefix.replace(/^\/+/, '')
  const objects: S3ListedObject[] = []
  let continuationToken: string | null = null
  let truncated = false

  for (let page = 0; page < 5; page++) {
    const remaining = maxObjects - objects.length
    if (remaining <= 0) {
      truncated = true
      break
    }

    const url = presignS3ListUrl(cfg, {
      prefix: normalizedPrefix,
      maxKeys: Math.min(1000, remaining),
      continuationToken
    })

    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(15000)
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`S3 목록 조회 실패 (${res.status}): ${errText.slice(0, 200)}`)
    }

    const xml = await res.text()
    const parsed = parseS3ListObjectsXml(xml)
    for (const item of parsed.objects) {
      if (objects.length < maxObjects) {
        objects.push(item)
      }
    }

    if (parsed.isTruncated && parsed.nextContinuationToken && objects.length < maxObjects) {
      continuationToken = parsed.nextContinuationToken
    } else {
      truncated = parsed.isTruncated
      break
    }
  }

  return { objects, truncated }
}

export interface S3ObjectRangeResult {
  buffer: Buffer
  totalSize: number
  lastModified: string | null
}

/**
 * S3/R2 객체의 앞부분 바이트(기본 128KB)와 함께 전체 크기·수정시각 메타데이터 조회
 */
export async function getS3ObjectRangeWithMeta(
  cfg: S3Config,
  key: string,
  maxBytes = 131072
): Promise<S3ObjectRangeResult> {
  const url = presignS3Url(cfg, 'GET', key, { expiresIn: 300 })
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Range: `bytes=0-${Math.max(1024, maxBytes) - 1}`
    },
    signal: AbortSignal.timeout(12000)
  })
  if (!res.ok && res.status !== 206) {
    const errText = await res.text().catch(() => '')
    throw new Error(`S3 헤더 조회 실패 (${res.status}): ${errText.slice(0, 200)}`)
  }
  const ab = await res.arrayBuffer()
  const rawBuf = Buffer.from(ab)
  const buffer = rawBuf.length > maxBytes ? rawBuf.subarray(0, maxBytes) : rawBuf

  const contentRange = res.headers.get('content-range') || ''
  const rangeTotalMatch = contentRange.match(/\/(\d+)$/)
  const contentLength = Number(res.headers.get('content-length'))
  const totalSize = rangeTotalMatch?.[1]
    ? Number(rangeTotalMatch[1])
    : (Number.isFinite(contentLength) && contentLength > 0 ? contentLength : rawBuf.length)

  const rawLastMod = res.headers.get('last-modified')
  const parsedLastMod = rawLastMod ? Date.parse(rawLastMod) : NaN
  const lastModified = Number.isFinite(parsedLastMod) ? new Date(parsedLastMod).toISOString() : null

  return { buffer, totalSize, lastModified }
}

/**
 * S3/R2 객체의 앞부분 바이트(기본 128KB)만 부분 다운로드 (EXIF/매직바이트 고속 추출용)
 */
export async function getS3ObjectRange(
  cfg: S3Config,
  key: string,
  maxBytes = 131072
): Promise<Buffer> {
  const { buffer } = await getS3ObjectRangeWithMeta(cfg, key, maxBytes)
  return buffer
}

export async function deleteS3Object(cfg: S3Config, key: string): Promise<void> {
  const url = presignS3Url(cfg, 'DELETE', key, { expiresIn: 300 })
  const res = await fetch(url, { method: 'DELETE' })
  if (!res.ok && res.status !== 404) {
    const text = await res.text().catch(() => '')
    throw new Error(`S3 삭제 실패 (${res.status}): ${text.slice(0, 200)}`)
  }
}

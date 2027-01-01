import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

/**
 * DB에 저장하는 비밀 값(개인 저장소 비밀 키 등) 암호화 · AES-256-GCM
 * - 키는 서버 비밀(BETTER_AUTH_SECRET)에서 만든다. 서버 비밀을 바꾸면 저장된 값은 다시 입력해야 한다
 * - 형식: v1.<iv>.<tag>.<본문> (base64url)
 */
const VERSION = 'v1'

/** 'waylog-' 는 이미 저장된 비밀 값을 여는 데 쓰이므로 이름이 바뀌어도 고치지 않음 */
function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(`waylog-secret-box:${secret}`).digest()
}

function serverSecret(): string {
  const secret = (process.env.BETTER_AUTH_SECRET || '').trim()
  if (!secret) throw new Error('BETTER_AUTH_SECRET 이 없어 비밀 값을 암호화할 수 없습니다.')
  return secret
}

export function sealSecret(plain: string, secret = serverSecret()): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret), iv)
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), body.toString('base64url')].join('.')
}

/** 열 수 없으면(형식 오류 · 서버 비밀 변경) null */
export function openSecret(sealed: string, secret = serverSecret()): string | null {
  const [version, iv, tag, body] = String(sealed || '').split('.')
  if (version !== VERSION || !iv || !tag || body === undefined) return null
  try {
    const decipher = createDecipheriv('aes-256-gcm', deriveKey(secret), Buffer.from(iv, 'base64url'))
    decipher.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

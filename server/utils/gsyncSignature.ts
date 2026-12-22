import { createHmac, timingSafeEqual } from 'node:crypto'

/** gsync 알림 서명: HMAC-SHA256(비밀 값, 시각 + "." + 본문) 의 16진수 */
export function signGsyncWebhook(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`, 'utf8').digest('hex')
}

/** 서명이 맞고 시각이 5분 안인지 */
export function verifyGsyncSignature(
  secret: string,
  timestamp: string | undefined,
  body: string,
  signature: string | undefined,
  nowSec = Math.floor(Date.now() / 1000)
): boolean {
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false
  if (Math.abs(nowSec - Number(timestamp)) > 300) return false
  const expected = Buffer.from(signGsyncWebhook(secret, timestamp, body), 'utf8')
  const given = Buffer.from(signature.trim().toLowerCase(), 'utf8')
  return expected.length === given.length && timingSafeEqual(expected, given)
}

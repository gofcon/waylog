import { createHash, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import type { ExportKeyState } from '#shared/types/domain'
import { apiError } from './apiError'
import type { WaylogDb } from './db'

const TOKEN_PREFIX = 'glog_ex_'

export interface ExportKeyRow {
  user_id: string
  token_hash: string
  token_hint: string
  last_used_at: string | null
  use_count: number | null
  created_at: string | null
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
const toIso = (value: string | null | undefined) => (value ? `${value.replace(' ', 'T')}Z` : null)

export function toExportKeyState(row: ExportKeyRow | null | undefined): ExportKeyState {
  return {
    configured: Boolean(row),
    hint: row?.token_hint || '',
    createdAt: toIso(row?.created_at),
    lastUsedAt: toIso(row?.last_used_at),
    useCount: Number(row?.use_count || 0)
  }
}

export const getExportKeyRow = (db: WaylogDb, userId: string) =>
  db.get<ExportKeyRow>('SELECT * FROM user_export_keys WHERE user_id = ?', [userId])

/** 새 키 발급 (있으면 바꿈). 키는 이 응답에서만 보여 주고 해시만 저장 */
export async function issueExportKey(db: WaylogDb, userId: string): Promise<string> {
  const token = `${TOKEN_PREFIX}${randomBytes(24).toString('hex')}`
  await db.run(
    `INSERT INTO user_export_keys (user_id, token_hash, token_hint) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, token_hint = excluded.token_hint,
       last_used_at = NULL, use_count = 0, created_at = CURRENT_TIMESTAMP`,
    [userId, hashToken(token), token.slice(-4)]
  )
  return token
}

/**
 * 내보내기 API 호출자
 * - 다른 앱: Authorization: Bearer glog_ex_… (또는 X-Api-Key)
 * - 로그인한 화면: 세션 (설정의 "받아 보기")
 */
export async function resolveExportUser(event: H3Event, db: WaylogDb): Promise<string> {
  const auth = getHeader(event, 'authorization') || ''
  const token = (auth.startsWith('Bearer ') ? auth.slice(7) : getHeader(event, 'x-api-key') || '').trim()
  if (token) {
    const row = token.startsWith(TOKEN_PREFIX)
      ? await db.get<{ user_id: string }>('SELECT user_id FROM user_export_keys WHERE token_hash = ?', [hashToken(token)])
      : undefined
    if (!row) throw apiError(401, 'UNAUTHORIZED', '내보내기 API 키가 올바르지 않습니다.')
    await db.run('UPDATE user_export_keys SET last_used_at = CURRENT_TIMESTAMP, use_count = use_count + 1 WHERE user_id = ?', [row.user_id])
    return row.user_id
  }
  const session = await getAuthSession(event)
  if (!session?.user?.id) throw apiError(401, 'UNAUTHORIZED', '내보내기 API 키가 필요합니다. (Authorization: Bearer <키>)')
  return session.user.id
}

import { createHash, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import type { ExportKeyItem } from '#shared/types/domain'
import { apiError } from './apiError'
import type { GDiaryDb } from './db'

const TOKEN_PREFIX = 'gdiary_ex_'
/** 이름을 바꾸기 전에 발급한 키. 계속 쓸 수 있음 */
const OLD_TOKEN_PREFIX = 'glog_ex_'
export const MAX_EXPORT_KEYS = 20

export interface ExportKeyRow {
  id: string
  user_id: string
  name: string
  token_hash: string
  token_hint: string
  last_used_at: string | null
  use_count: number | null
  created_at: string | null
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
const toIso = (value: string | null | undefined) => (value ? `${value.replace(' ', 'T')}Z` : null)

export function toExportKeyItem(row: ExportKeyRow): ExportKeyItem {
  return {
    id: row.id,
    name: row.name || '',
    hint: row.token_hint || '',
    createdAt: toIso(row.created_at),
    lastUsedAt: toIso(row.last_used_at),
    useCount: Number(row.use_count || 0)
  }
}

export async function listExportKeys(db: GDiaryDb, userId: string): Promise<ExportKeyItem[]> {
  const rows = await db.all<ExportKeyRow>(
    'SELECT * FROM user_export_keys WHERE user_id = ? ORDER BY created_at DESC, id DESC',
    [userId]
  )
  return rows.map(toExportKeyItem)
}

/** 새 키 추가 발급 (기존 키는 유지). 키는 이 응답에서만 보여 주고 해시만 저장 */
export async function issueExportKey(
  db: GDiaryDb,
  userId: string,
  rawName = ''
): Promise<{ key: ExportKeyItem, token: string }> {
  const countRow = await db.get<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM user_export_keys WHERE user_id = ?',
    [userId]
  )
  if (Number(countRow?.cnt || 0) >= MAX_EXPORT_KEYS) {
    throw apiError(400, 'INVALID_INPUT', `API 키는 최대 ${MAX_EXPORT_KEYS}개까지 발급할 수 있습니다.`)
  }

  const name = rawName.trim().slice(0, 60)
  const id = `exk_${randomBytes(8).toString('hex')}`
  const token = `${TOKEN_PREFIX}${randomBytes(24).toString('hex')}`
  await db.run(
    `INSERT INTO user_export_keys (id, user_id, name, token_hash, token_hint)
     VALUES (?, ?, ?, ?, ?)`,
    [id, userId, name, hashToken(token), token.slice(-4)]
  )
  const row = await db.get<ExportKeyRow>('SELECT * FROM user_export_keys WHERE id = ?', [id])
  if (!row) throw apiError(500, 'INTERNAL_ERROR', 'API 키를 저장하지 못했습니다.')
  return { key: toExportKeyItem(row), token }
}

/** 특정 키 1개만 삭제 (다른 키는 그대로 유지) */
export async function deleteExportKey(db: GDiaryDb, userId: string, keyId: string): Promise<void> {
  const id = keyId.trim()
  if (!id) throw apiError(400, 'INVALID_INPUT', '삭제할 API 키 ID가 필요합니다.')
  const res = await db.run(
    'DELETE FROM user_export_keys WHERE id = ? AND user_id = ?',
    [id, userId]
  )
  if (!res.changes) {
    throw apiError(404, 'RECORD_NOT_FOUND', 'API 키를 찾을 수 없습니다.')
  }
}

/**
 * 요청 헤더의 API 키로 사용자 찾기 (Authorization: Bearer gdiary_ex_… 또는 X-Api-Key)
 * - 키가 없으면 null, 키가 틀리면 401
 */
export async function findExportKeyUser(event: H3Event, db: GDiaryDb): Promise<string | null> {
  const auth = getHeader(event, 'authorization') || ''
  const token = (auth.startsWith('Bearer ') ? auth.slice(7) : getHeader(event, 'x-api-key') || '').trim()
  if (!token) return null
  const row = token.startsWith(TOKEN_PREFIX) || token.startsWith(OLD_TOKEN_PREFIX)
    ? await db.get<{ id: string, user_id: string }>(
        'SELECT id, user_id FROM user_export_keys WHERE token_hash = ?',
        [hashToken(token)]
      )
    : undefined
  if (!row) throw apiError(401, 'UNAUTHORIZED', 'API 키가 올바르지 않습니다.')
  await db.run(
    'UPDATE user_export_keys SET last_used_at = CURRENT_TIMESTAMP, use_count = use_count + 1 WHERE id = ?',
    [row.id]
  )
  return row.user_id
}

/**
 * 내보내기 API 호출자
 * - 다른 앱: Authorization: Bearer gdiary_ex_… (또는 X-Api-Key)
 * - 로그인한 화면: 세션 (설정의 "받아 보기")
 */
export async function resolveExportUser(event: H3Event, db: GDiaryDb): Promise<string> {
  const keyUser = await findExportKeyUser(event, db)
  if (keyUser) return keyUser
  const session = await getAuthSession(event)
  if (!session?.user?.id) throw apiError(401, 'UNAUTHORIZED', '내보내기 API 키가 필요합니다. (Authorization: Bearer <키>)')
  return session.user.id
}

import type { Journal } from '#shared/types/domain'
import type { SqlArg, WaylogQueryRunner } from './db'

/**
 * 일기는 사용자별 개인 전용 항목 — `user_journals (user_id, date)` 에 저장하며 공유하지 않는다.
 *
 * 레거시 `journals` 테이블(date PK)은 timeline_events.journal_date 의 FK 대상(빈 날짜 행)으로 유지하고,
 * 그 안의 기존 본문은 "레거시 소유자"(대표 관리자, 없으면 최초 가입자)만 볼 수 있다.
 * - 레거시 소유자가 해당 날짜 일기를 저장하면 user_journals 로 복사되어 이후 그쪽이 우선한다.
 * - `scripts/migrate-journals-per-user.mjs` 는 레거시 본문을 미리 옮기고 비우는 선택적 정리 작업이다.
 */
export interface JournalOwner {
  userId: string
  /** 레거시 journals 본문·timeline_events.is_applied 의 소유자인지 */
  ownsLegacy: boolean
}

export type JournalFields = Pick<Journal, 'title' | 'content' | 'weather' | 'mood' | 'tags'>

const DEFAULT_FIELDS: JournalFields = { title: '', content: '', weather: 'sunny', mood: 'good', tags: '' }
const FIELD_KEYS = Object.keys(DEFAULT_FIELDS) as (keyof JournalFields)[]

/** 레거시(user_id NULL) 데이터 소유자: 대표 관리자(admin_yn = 'Y' 최초 가입자), 없으면 최초 가입자 */
export async function getLegacyOwnerUserId(db: WaylogQueryRunner): Promise<string | null> {
  const row = await db.get<{ id: string }>(
    `SELECT id FROM user
     ORDER BY CASE WHEN UPPER(COALESCE(admin_yn, 'N')) = 'Y' THEN 0 ELSE 1 END, createdAt ASC
     LIMIT 1`
  )
  return row?.id || null
}

export async function resolveJournalOwner(db: WaylogQueryRunner, userId: string): Promise<JournalOwner> {
  return { userId, ownsLegacy: (await getLegacyOwnerUserId(db)) === userId }
}

/**
 * timeline_events 조회에 본인 일기 본문·제목을 붙이는 JOIN 절과 컬럼식
 * - eventAlias.journal_date 기준, Turso 호환(상관 서브쿼리 없음)
 */
export function journalJoinSql(eventAlias: string, owner: JournalOwner): { join: string, contentExpr: string, titleExpr: string, args: SqlArg[] } {
  const join = `LEFT JOIN user_journals uj ON uj.date = ${eventAlias}.journal_date AND uj.user_id = ?
      ${owner.ownsLegacy ? `LEFT JOIN journals lj ON lj.date = ${eventAlias}.journal_date` : ''}`
  return {
    join,
    contentExpr: owner.ownsLegacy ? 'COALESCE(uj.content, lj.content)' : 'uj.content',
    titleExpr: owner.ownsLegacy ? 'COALESCE(uj.title, lj.title)' : 'uj.title',
    args: [owner.userId]
  }
}

/** 본인 일기 1건 (user_journals 우선, 레거시 소유자는 journals 레거시 본문으로 폴백) */
export async function getJournal(db: WaylogQueryRunner, owner: JournalOwner, date: string): Promise<Journal | undefined> {
  const own = await db.get<Journal>('SELECT * FROM user_journals WHERE user_id = ? AND date = ?', [owner.userId, date])
  if (own) return own
  if (!owner.ownsLegacy) return undefined
  const legacy = await db.get<Journal>('SELECT * FROM journals WHERE date = ?', [date])
  return legacy ? { ...legacy, user_id: owner.userId } : undefined
}

/** 본인 일기 목록 (캘린더·내보내기용, 날짜 내림차순) */
export async function listJournals(db: WaylogQueryRunner, owner: JournalOwner): Promise<Journal[]> {
  const own = await db.all<Journal>('SELECT * FROM user_journals WHERE user_id = ?', [owner.userId])
  const byDate = new Map(own.map(j => [j.date, j]))
  if (owner.ownsLegacy) {
    const legacy = await db.all<Journal>(
      'SELECT * FROM journals WHERE LENGTH(TRIM(COALESCE(content, \'\'))) > 0 OR LENGTH(TRIM(COALESCE(title, \'\'))) > 0'
    )
    for (const j of legacy) {
      if (!byDate.has(j.date)) byDate.set(j.date, { ...j, user_id: owner.userId })
    }
  }
  return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date))
}

/**
 * 본인 일기 저장 (지정 필드만 갱신, 없으면 생성 — 레거시 본문이 있으면 그 값을 이어받음)
 */
export async function saveJournal(
  db: WaylogQueryRunner,
  owner: JournalOwner,
  date: string,
  fields: Partial<JournalFields>
): Promise<void> {
  const base = { ...DEFAULT_FIELDS, ...pickFields(await getJournal(db, owner, date)) }
  const row = { ...base, ...pickFields(fields) }
  await db.run(
    `INSERT INTO user_journals (user_id, date, title, content, weather, mood, tags, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id, date) DO UPDATE SET
       title = excluded.title,
       content = excluded.content,
       weather = excluded.weather,
       mood = excluded.mood,
       tags = excluded.tags,
       updated_at = CURRENT_TIMESTAMP`,
    [owner.userId, date, row.title, row.content, row.weather, row.mood, row.tags]
  )
}

function pickFields(src: Partial<Journal> | undefined): Partial<JournalFields> {
  const out: Partial<JournalFields> = {}
  if (!src) return out
  for (const k of FIELD_KEYS) {
    const v = src[k]
    if (v !== undefined && v !== null) out[k] = String(v)
  }
  return out
}

/**
 * 본인 일기 본문 변환 (변경이 있을 때만 저장)
 * - mutate 가 null 을 반환하면 저장하지 않음
 * - createIfMissing 이면 일기가 없을 때 defaultTitle 로 새로 만듦
 */
export async function updateJournalContent(
  db: WaylogQueryRunner,
  owner: JournalOwner,
  date: string,
  mutate: (content: string) => string | null,
  options: { createIfMissing?: boolean, defaultTitle?: string } = {}
): Promise<boolean> {
  const existing = await getJournal(db, owner, date)
  if (!existing && !options.createIfMissing) return false

  const current = existing?.content || ''
  const next = mutate(current)
  if (next === null || (existing && next === current)) return false

  await saveJournal(db, owner, date, existing
    ? { content: next }
    : { content: next, title: options.defaultTitle || '' })
  return true
}

/* ---------------- 일기 반영 상태 (사용자별) ---------------- */

/** 이벤트를 본인 일기에 반영됨으로 기록 */
export async function markEventsApplied(
  db: WaylogQueryRunner,
  userId: string,
  events: { id: string, journal_date: string }[]
): Promise<void> {
  for (const ev of events) {
    await db.run(
      'INSERT OR IGNORE INTO journal_applied_events (user_id, event_id, journal_date) VALUES (?, ?, ?)',
      [userId, ev.id, ev.journal_date]
    )
  }
}

/** 본인 일기 반영 기록 해제 (레거시 timeline_events.is_applied 도 본인 소유 기록이면 함께 해제) */
export async function unmarkEventsApplied(db: WaylogQueryRunner, owner: JournalOwner, eventIds: string[]): Promise<void> {
  for (let i = 0; i < eventIds.length; i += 400) {
    const chunk = eventIds.slice(i, i + 400)
    const ph = chunk.map(() => '?').join(',')
    await db.run(`DELETE FROM journal_applied_events WHERE user_id = ? AND event_id IN (${ph})`, [owner.userId, ...chunk])
    await db.run(
      `UPDATE timeline_events SET is_applied = 0
       WHERE id IN (${ph}) AND (user_id = ? ${owner.ownsLegacy ? 'OR user_id IS NULL' : ''})`,
      [...chunk, owner.userId]
    )
  }
}

/**
 * 조회 결과의 is_applied 를 요청 사용자 기준으로 다시 계산
 * - journal_applied_events 에 본인 기록이 있으면 1
 * - 레거시 timeline_events.is_applied = 1 은 이벤트 소유자 본인(레거시 행은 레거시 소유자)에게만 유효
 */
export async function applyViewerAppliedState<T extends { id: string, user_id?: string | null, is_applied?: number | null }>(
  db: WaylogQueryRunner,
  owner: JournalOwner,
  rows: T[]
): Promise<T[]> {
  if (rows.length === 0) return rows
  const applied = new Set<string>()
  const ids = rows.map(r => r.id)
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400)
    const found = await db.all<{ event_id: string }>(
      `SELECT event_id FROM journal_applied_events WHERE user_id = ? AND event_id IN (${chunk.map(() => '?').join(',')})`,
      [owner.userId, ...chunk]
    )
    for (const f of found) applied.add(f.event_id)
  }
  for (const row of rows) {
    const ownsEvent = row.user_id ? row.user_id === owner.userId : owner.ownsLegacy
    row.is_applied = applied.has(row.id) || (ownsEvent && row.is_applied === 1) ? 1 : 0
  }
  return rows
}

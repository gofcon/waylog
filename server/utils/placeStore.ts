import { randomUUID } from 'node:crypto'
import type { SqlArg, WaylogDb } from './db'
import { apiError } from './apiError'
import { DEFAULT_LOCATION_RADIUS_METERS, type SavedLocationCandidate } from './locationMatcher'
import { getPrimaryAdminUserId, SYSTEM_FALLBACK_USER_ID, SYSTEM_LOCATION_SQL_EXPR } from './security'

/** 아직 아무에게도 공유하지 않은 내 것 (앱과 같은 글자). 항상 user_id 와 함께 조회할 것 */
export const PRIVATE_ORG_ID = 'own'

/** 자동으로 찾은 주소의 주인. uid 가 없고, 지울 때 행을 정말 지움 */
export const AUTO_PLACE_OWNER_ID = SYSTEM_FALLBACK_USER_ID

export type PlaceRow = SavedLocationCandidate & {
  id: number
  uid: string | null
  base_uid: string | null
  user_id: string
  organization_id: string
  radius: number
  created_at: number
  updated_at: number
  edited_at: number | null
}

/** location_cache lc LEFT JOIN user u 로 장소를 읽는 공통 부분 */
export const PLACE_SELECT_SQL = `
  SELECT lc.id, lc.uid, lc.base_uid, lc.coord_key, lc.lat, lc.lng, lc.title, lc.address, lc.source,
         COALESCE(lc.radius, ${DEFAULT_LOCATION_RADIUS_METERS}) as radius, lc.user_id, lc.organization_id,
         UPPER(COALESCE(u.admin_yn, 'N')) as owner_admin_yn,
         lc.created_at, lc.updated_at, lc.edited_at
  FROM location_cache lc
  LEFT JOIN user u ON lc.user_id = u.id`

export interface PlaceScope {
  userId?: string | null
  orgIds?: string[]
}

interface SqlCondition { sql: string, args: SqlArg[] }

/** 내가 이름을 고친 원본은 뺌 (고친 내 장소가 대신 나옴) */
export function notOverriddenCondition(userId: string): SqlCondition {
  return {
    sql: '(lc.uid IS NULL OR lc.user_id = ? OR lc.uid NOT IN (SELECT base_uid FROM location_cache WHERE user_id = ? AND base_uid IS NOT NULL AND deleted_at IS NULL))',
    args: [userId, userId]
  }
}

/** 볼 수 있는 장소: 시스템 장소 + 내 장소 + 조직이 공유한 장소 */
export function visiblePlaceCondition({ userId, orgIds = [] }: PlaceScope): SqlCondition {
  const parts = [SYSTEM_LOCATION_SQL_EXPR]
  const args: SqlArg[] = []
  if (userId) {
    parts.push('lc.user_id = ?')
    args.push(userId)
  }
  if (orgIds.length > 0) {
    parts.push(`lc.organization_id IN (${orgIds.map(() => '?').join(', ')})`)
    args.push(...orgIds)
  }
  const visible = `lc.deleted_at IS NULL AND (${parts.join(' OR ')})`
  if (!userId) return { sql: visible, args }
  const notOverridden = notOverriddenCondition(userId)
  return { sql: `${visible} AND ${notOverridden.sql}`, args: [...args, ...notOverridden.args] }
}

export interface PlaceBox { minLat: number, maxLat: number, minLng: number, maxLng: number }

export function boxAround(lat: number, lng: number, latDelta = 0.012): PlaceBox {
  const lngDelta = latDelta / Math.max(0.2, Math.cos((lat * Math.PI) / 180))
  return { minLat: lat - latDelta, maxLat: lat + latDelta, minLng: lng - lngDelta, maxLng: lng + lngDelta }
}

export function loadVisiblePlacesInBox(db: WaylogDb, scope: PlaceScope, box: PlaceBox): Promise<PlaceRow[]> {
  const condition = visiblePlaceCondition(scope)
  return db.all<PlaceRow>(
    `${PLACE_SELECT_SQL} WHERE lc.lat BETWEEN ? AND ? AND lc.lng BETWEEN ? AND ? AND ${condition.sql}`,
    [box.minLat, box.maxLat, box.minLng, box.maxLng, ...condition.args]
  )
}

/**
 * 새 장소를 넣을 때 겹치는지 볼 장소: 시스템 장소 + 내 장소
 * - 자동으로 찾은 주소는 뺌. 언제든 지워질 수 있어 묶음에 넣지 않음
 * - 내가 이름을 고친 원본도 넣음. 원래 이름으로 다시 가져와도 하나 더 생기지 않게 함
 */
export function loadPlacesForDuplicateCheck(db: WaylogDb, userId: string, box: PlaceBox): Promise<PlaceRow[]> {
  return db.all<PlaceRow>(
    `${PLACE_SELECT_SQL}
     WHERE lc.lat BETWEEN ? AND ? AND lc.lng BETWEEN ? AND ?
       AND lc.deleted_at IS NULL AND lc.uid IS NOT NULL AND (${SYSTEM_LOCATION_SQL_EXPR} OR lc.user_id = ?)`,
    [box.minLat, box.maxLat, box.minLng, box.maxLng, userId]
  )
}

export function findPlaceById(db: WaylogDb, id: number): Promise<PlaceRow | undefined> {
  return db.get<PlaceRow>(`${PLACE_SELECT_SQL} WHERE lc.id = ? AND lc.deleted_at IS NULL`, [id])
}

export async function loadMemberOrgIds(db: WaylogDb, userId: string): Promise<string[]> {
  const rows = await db.all<{ organizationId: string }>('SELECT organizationId FROM member WHERE userId = ?', [userId])
  return rows.map(r => r.organizationId).filter(Boolean)
}

/** 등록하고 가져온 장소와 묶음의 주인: 관리자면 시스템 공용(대표 관리자), 아니면 나 */
export async function resolvePlaceOwnerId(db: WaylogDb, actor: { userId: string, isAdmin: boolean }): Promise<string> {
  return actor.isAdmin ? await getPrimaryAdminUserId(db) : actor.userId
}

export interface NewPlace {
  userId: string
  coordKey: string
  lat: number
  lng: number
  title: string
  address: string
  source: string
  radius: number
  baseUid?: string | null
  uid?: string
  /** 앱에서 고친 시각. 웹에서 만들면 지금 */
  editedAt?: number
}

export function insertPlaceStatement(place: NewPlace, now = Date.now()): { sql: string, args: SqlArg[] } {
  return {
    sql: `INSERT INTO location_cache (uid, user_id, organization_id, base_uid, coord_key, lat, lng, title, address, source, radius, created_at, updated_at, edited_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      place.uid ?? randomUUID(), place.userId, PRIVATE_ORG_ID, place.baseUid ?? null, place.coordKey, place.lat, place.lng,
      place.title, place.address, place.source, place.radius, now, now, place.editedAt ?? now
    ]
  }
}

/** 이 장소를 쓰는 방문의 이름을 바꿈. 직접 붙인 이름(custom_title)이 있으면 화면에는 그 이름이 그대로 보임 */
export function renameVisitsStatement(
  { fromUid, toUid, title, userId }: { fromUid: string, toUid: string | null, title: string, userId?: string }
): { sql: string, args: SqlArg[] } {
  return {
    sql: `UPDATE timeline_events SET title = ?, place_uid = ? WHERE place_uid = ?${userId ? ' AND user_id = ?' : ''}`,
    args: userId ? [title, toUid, fromUid, userId] : [title, toUid, fromUid]
  }
}

/* ── 장소 묶음 ─────────────────────────────── */

export interface PlaceGroupRow {
  id: number
  uid: string
  user_id: string
  name: string
  is_system: number
}

const GROUP_SYSTEM_SQL = `(UPPER(COALESCE(u.admin_yn, 'N')) = 'Y' OR g.user_id = '${SYSTEM_FALLBACK_USER_ID}')`
const GROUP_SELECT_SQL = `
  SELECT g.id, g.uid, g.user_id, g.name, CASE WHEN ${GROUP_SYSTEM_SQL} THEN 1 ELSE 0 END as is_system
  FROM place_groups g
  LEFT JOIN user u ON g.user_id = u.id`

/** 볼 수 있는 묶음: 시스템 묶음 + 내 묶음 */
export function loadVisibleGroups(db: WaylogDb, userId: string): Promise<PlaceGroupRow[]> {
  return db.all<PlaceGroupRow>(
    `${GROUP_SELECT_SQL} WHERE g.deleted_at IS NULL AND (${GROUP_SYSTEM_SQL} OR g.user_id = ?) ORDER BY is_system, g.name`,
    [userId]
  )
}

export function canEditGroup(group: PlaceGroupRow, actor: { userId: string, isAdmin: boolean }): boolean {
  return group.is_system ? actor.isAdmin : group.user_id === actor.userId
}

/** 고칠 수 있는 묶음만 돌려줌: 내 묶음, 관리자면 시스템 묶음 */
export async function requireEditableGroup(
  db: WaylogDb,
  actor: { userId: string, isAdmin: boolean },
  uid: string
): Promise<PlaceGroupRow> {
  const group = (await loadVisibleGroups(db, actor.userId)).find(g => g.uid === uid && canEditGroup(g, actor))
  if (!group) throw apiError(404, 'PLACE_GROUP_NOT_FOUND', '고칠 수 있는 장소 묶음을 찾을 수 없습니다.')
  return group
}

export function findGroupByName(db: WaylogDb, ownerId: string, name: string): Promise<PlaceGroupRow | undefined> {
  return db.get<PlaceGroupRow>(`${GROUP_SELECT_SQL} WHERE g.deleted_at IS NULL AND g.user_id = ? AND g.name = ?`, [ownerId, name])
}

/** 같은 이름의 묶음이 있으면 그것을, 없으면 새로 만들어 돌려줌 */
export async function ensureGroup(db: WaylogDb, ownerId: string, name: string): Promise<PlaceGroupRow> {
  const existing = await findGroupByName(db, ownerId, name)
  if (existing) return existing
  await db.run('INSERT INTO place_groups (uid, user_id, organization_id, name, edited_at) VALUES (?, ?, ?, ?, ?)', [
    randomUUID(), ownerId, PRIVATE_ORG_ID, name, Date.now()
  ])
  return (await findGroupByName(db, ownerId, name))!
}

export function touchGroupStatement(groupId: number, now = Date.now()): { sql: string, args: SqlArg[] } {
  return { sql: 'UPDATE place_groups SET edited_at = MAX(?, edited_at + 1) WHERE id = ?', args: [now, groupId] }
}

/** 장소를 지우는 문장. 권한은 부르는 쪽에서 먼저 확인할 것 */
export async function deletePlaceStatements(
  db: WaylogDb,
  places: Pick<PlaceRow, 'id' | 'uid' | 'base_uid' | 'user_id'>[],
  now = Date.now()
): Promise<{ sql: string, args: SqlArg[] }[]> {
  const statements: { sql: string, args: SqlArg[] }[] = []

  // 이름을 고친 내 장소의 원본 이름 (원본이 남아 있을 때만)
  const baseUids = [...new Set(places.map(p => p.base_uid).filter((uid): uid is string => Boolean(uid)))]
  const baseTitles = new Map<string, string>()
  for (let i = 0; i < baseUids.length; i += 200) {
    const chunk = baseUids.slice(i, i + 200)
    const rows = await db.all<{ uid: string, title: string }>(
      `SELECT uid, title FROM location_cache WHERE deleted_at IS NULL AND uid IN (${chunk.map(() => '?').join(',')})`,
      chunk
    )
    for (const row of rows) baseTitles.set(row.uid, row.title)
  }

  for (const place of places) {
    if (!place.uid) {
      statements.push(
        { sql: 'DELETE FROM user_owntracks_places WHERE location_id = ?', args: [place.id] },
        { sql: 'DELETE FROM place_group_items WHERE location_id = ?', args: [place.id] },
        { sql: 'DELETE FROM location_cache WHERE id = ?', args: [place.id] }
      )
      continue
    }
    statements.push({
      sql: 'UPDATE location_cache SET deleted_at = ?, edited_at = MAX(?, COALESCE(edited_at, 0) + 1), updated_at = ? WHERE id = ?',
      args: [now, now, now, place.id]
    })
    const baseTitle = place.base_uid ? baseTitles.get(place.base_uid) : undefined
    if (baseTitle) {
      statements.push(renameVisitsStatement({ fromUid: place.uid, toUid: place.base_uid, title: baseTitle, userId: place.user_id }))
    }
  }
  return statements
}

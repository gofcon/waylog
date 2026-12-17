import type { H3Event } from 'h3'
import { getDb, type WaylogQueryRunner } from './db'
import { canModifyEvent, canModifyPhoto, eventScopeCondition, type DataScope } from './dataScopeRules'
import { requireAuthSession } from './security'
import { apiError } from './apiError'

export async function resolveDataScope(event: H3Event, requestedOrgId?: string | null): Promise<DataScope> {
  const session = await requireAuthSession(event)
  const userId = session.user.id
  const db = await getDb()

  const [memberships, userRow, adminRow] = await Promise.all([
    db.all<{ organizationId: string, role: string }>(
      'SELECT organizationId, role FROM member WHERE userId = ? ORDER BY createdAt ASC',
      [userId]
    ),
    db.get<{ admin_yn?: string }>('SELECT admin_yn FROM user WHERE id = ?', [userId]),
    db.get<{ id: string }>('SELECT id FROM user WHERE UPPER(COALESCE(admin_yn, \'N\')) = \'Y\' LIMIT 1')
  ])

  const requested = requestedOrgId?.trim() || null
  if (requested && !memberships.some(m => m.organizationId === requested)) {
    throw apiError(403, 'ORG_NOT_MEMBER', '소속되지 않은 조직입니다.')
  }

  const activeOrgId = session.session.activeOrganizationId || null
  const membership = memberships.find(m => m.organizationId === (requested || activeOrgId))
    || memberships[0]
    || null

  const isAdmin = (userRow?.admin_yn || 'N').toUpperCase() === 'Y'
  const isOrgManager = membership?.role === 'owner' || membership?.role === 'admin'

  return {
    userId,
    orgId: membership?.organizationId || null,
    isAdmin,
    isOrgManager,
    canManageLegacy: isAdmin || (!adminRow && isOrgManager)
  }
}

async function loadOwnDeviceKeys(db: WaylogQueryRunner, userId: string): Promise<Set<string>> {
  const rows = await db.all<{ device_id: string, tracker_id: string | null }>(
    'SELECT device_id, tracker_id FROM user_devices WHERE user_id = ?',
    [userId]
  )
  const keys = new Set<string>()
  for (const d of rows) {
    if (d.device_id) keys.add(d.device_id.toLowerCase())
    if (d.tracker_id) keys.add(d.tracker_id.toLowerCase())
  }
  return keys
}

/**
 * 목록 응답용: 각 이벤트에 can_modify(수정·삭제·위치 이동·공유 설정 가능 여부) 표시
 * - 판단 규칙은 assertCanModifyEvents 와 동일 (화면은 이 값으로 버튼을 끄고, 서버는 다시 검사)
 */
export async function markModifiableEvents<T extends { user_id?: string | null, device_id?: string | null }>(
  db: WaylogQueryRunner,
  scope: DataScope,
  events: T[]
): Promise<void> {
  if (events.length === 0) return
  const ownDeviceKeys = await loadOwnDeviceKeys(db, scope.userId)
  for (const ev of events) {
    (ev as T & { can_modify: boolean }).can_modify = canModifyEvent(ev, scope, ownDeviceKeys)
  }
}

/**
 * 이벤트 수정/삭제 권한 검사 — 본인 소유 항목만 (하나라도 권한이 없으면 403)
 */
export async function assertCanModifyEvents(
  db: WaylogQueryRunner,
  scope: DataScope,
  events: { user_id?: string | null, device_id?: string | null }[]
): Promise<void> {
  if (events.length === 0) return
  const ownDeviceKeys = await loadOwnDeviceKeys(db, scope.userId)
  if (!events.every(ev => canModifyEvent(ev, scope, ownDeviceKeys))) {
    throw apiError(403, 'RECORD_NOT_OWNER', '본인 기록만 수정할 수 있습니다.')
  }
}

/**
 * 단일 이벤트 조회 + 수정 권한 검사 (없으면 404, 권한 없으면 403)
 */
export async function requireModifiableEvent<T extends { user_id?: string | null, device_id?: string | null }>(
  db: WaylogQueryRunner,
  scope: DataScope,
  eventId: string
): Promise<T> {
  const row = await db.get<T>('SELECT * FROM timeline_events WHERE id = ?', [eventId])
  if (!row) {
    throw apiError(404, 'RECORD_NOT_FOUND', '기록을 찾을 수 없습니다.')
  }
  await assertCanModifyEvents(db, scope, [row])
  return row
}

/**
 * 이벤트 조회 권한 검사 (범위 밖이면 존재 여부를 노출하지 않도록 404)
 */
export async function assertCanViewEvents(db: WaylogQueryRunner, scope: DataScope, eventIds: string[]): Promise<void> {
  const ids = Array.from(new Set(eventIds.filter(Boolean)))
  if (ids.length === 0) return
  const cond = eventScopeCondition('e', scope)
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400)
    const rows = await db.all<{ id: string }>(
      `SELECT e.id FROM timeline_events e WHERE e.id IN (${chunk.map(() => '?').join(',')}) AND ${cond.sql}`,
      [...chunk, ...cond.args]
    )
    if (rows.length !== chunk.length) {
      throw apiError(404, 'RECORD_NOT_FOUND', '기록을 찾을 수 없습니다.')
    }
  }
}

/**
 * 단일 이벤트 조회 (조회 범위 밖이거나 없으면 404) — 본인 사진을 공유된 방문 기록에 첨부할 때 사용
 */
export async function requireViewableEvent<T>(db: WaylogQueryRunner, scope: DataScope, eventId: string): Promise<T> {
  const cond = eventScopeCondition('e', scope)
  const row = await db.get<T>(`SELECT e.* FROM timeline_events e WHERE e.id = ? AND ${cond.sql}`, [eventId, ...cond.args])
  if (!row) {
    throw apiError(404, 'RECORD_NOT_FOUND', '기록을 찾을 수 없습니다.')
  }
  return row
}

export async function assertCanViewEvent(db: WaylogQueryRunner, scope: DataScope, eventId: string): Promise<void> {
  await assertCanViewEvents(db, scope, [eventId])
}

/**
 * 사진 접근 권한 검사
 * - view: 연결된 이벤트 조회 범위 안이고, 본인 사진이거나 공유(is_shared) 사진
 * - modify: 사진 소유자 본인 (소유자 미지정 레거시 사진은 이벤트 수정 권한)
 */
export async function requirePhotoAccess<T extends { event_id: string, user_id?: string | null, is_shared?: number | null }>(
  db: WaylogQueryRunner,
  scope: DataScope,
  photo: T | undefined,
  mode: 'view' | 'modify'
): Promise<T> {
  if (!photo) {
    throw apiError(404, 'PHOTO_NOT_FOUND', '사진을 찾을 수 없습니다.')
  }
  const isOwner = Boolean(photo.user_id) && photo.user_id === scope.userId
  if (mode === 'view') {
    if (isOwner) return photo
    if (photo.is_shared === 0) {
      throw apiError(404, 'PHOTO_NOT_FOUND', '사진을 찾을 수 없습니다.')
    }
    await assertCanViewEvent(db, scope, photo.event_id)
    return photo
  }

  let eventModifiable = false
  if (!photo.user_id) {
    const ev = await db.get<{ user_id?: string | null, device_id?: string | null }>(
      'SELECT user_id, device_id FROM timeline_events WHERE id = ?',
      [photo.event_id]
    )
    eventModifiable = Boolean(ev) && canModifyEvent(ev!, scope, await loadOwnDeviceKeys(db, scope.userId))
  }
  if (!canModifyPhoto(photo, scope, eventModifiable)) {
    throw apiError(403, 'PHOTO_NOT_OWNER', '본인 사진만 수정할 수 있습니다.')
  }
  return photo
}

import { VISIT_SOURCES } from '../../shared/utils/eventSources.ts'
import type { SqlArg } from './db'

/**
 * 요청 사용자의 데이터 접근 범위 (규칙: docs/refactoring-plan.md "데이터 공유 규칙")
 * - 작성/수정/삭제: 본인 소유 항목만
 * - 조회: 본인 항목 + 조직 구성원의 방문 기록 + 구성원이 공유한 메모·지출·사진
 */
export interface DataScope {
  userId: string
  /** 활성 조직 (요청 orgId → 세션 활성 조직 → 최초 소속 조직 순, 소속 검증 완료) */
  orgId: string | null
  /** user.admin_yn = 'Y' */
  isAdmin: boolean
  /** 활성 조직의 owner/admin (조직 설정 관리용, 구성원 기록 수정 권한은 없음) */
  isOrgManager: boolean
  /**
   * 소유자 미지정(user_id NULL) 레거시 기록 수정 가능 여부
   * - 시스템 관리자, 또는 시스템 관리자가 아직 없는 설치(단일 사용자)에서 조직 owner/admin
   */
  canManageLegacy: boolean
}

const deviceMatchSql = (alias: string, devicesWhere: string) => `(
      ${alias}.device_id IS NOT NULL AND ${alias}.device_id != '' AND (
        ${alias}.device_id IN (SELECT device_id FROM user_devices WHERE ${devicesWhere})
        OR LOWER(${alias}.device_id) IN (SELECT LOWER(tracker_id) FROM user_devices WHERE ${devicesWhere} AND tracker_id IS NOT NULL AND tracker_id != '')
      )
    )`

/** 조직 구성원에게 항상 공유되는 방문/위치 기록 소스 */
export const ORG_SHARED_EVENT_SOURCES = VISIT_SOURCES
/** 본인만 볼 수 있고 공유할 수 없는 소스 (웹기록) */
export const PRIVATE_EVENT_SOURCES = ['chrome'] as const

const sqlList = (values: readonly string[]) => values.map(v => `'${v}'`).join(', ')

/** 사용자·기기가 모두 없는 레거시 기록 */
const unattributedSql = (alias: string) => `(${alias}.user_id IS NULL AND COALESCE(${alias}.device_id, '') = '')`

/**
 * timeline_events 조회 범위 WHERE 조건 (alias 예: 'e')
 * - 본인 기록·본인 기기 기록: 전부
 * - 시스템 관리자: 사용자·기기 미지정 레거시 기록 전부 (단일 사용자 시절 데이터)
 * - 조직 구성원·조직 기기·레거시 기록: 방문 기록(gps_tracker/google)은 항상,
 *   메모·지출 등은 작성자가 공유(is_shared = 1)한 경우만, 웹기록(chrome)은 제외
 */
export function eventScopeCondition(alias: string, scope: DataScope): { sql: string, args: SqlArg[] } {
  const parts = [`${alias}.user_id = ?`, deviceMatchSql(alias, 'user_id = ?')]
  const args: SqlArg[] = [scope.userId, scope.userId, scope.userId]

  if (scope.isAdmin) {
    parts.push(unattributedSql(alias))
  }

  if (scope.orgId) {
    parts.push(`(
      (
        ${alias}.user_id IN (SELECT userId FROM member WHERE organizationId = ?)
        OR ${deviceMatchSql(alias, 'organization_id = ?')}
        OR ${unattributedSql(alias)}
      )
      AND COALESCE(${alias}.source, '') NOT IN (${sqlList(PRIVATE_EVENT_SOURCES)})
      AND (${alias}.source IN (${sqlList(ORG_SHARED_EVENT_SOURCES)}) OR COALESCE(${alias}.is_shared, 0) = 1)
    )`)
    args.push(scope.orgId, scope.orgId, scope.orgId)
  }

  return { sql: `(${parts.join('\n    OR ')})`, args }
}

/**
 * 사진 조회 조건 (이벤트 조회 범위를 통과한 사진 중)
 * - 본인 사진은 항상, 다른 사용자 사진은 공유(is_shared 기본 1)된 경우만
 */
export function photoVisibilityCondition(alias: string, userId: string): { sql: string, args: SqlArg[] } {
  return {
    sql: `(${alias}.user_id = ? OR COALESCE(${alias}.is_shared, 1) = 1)`,
    args: [userId]
  }
}

type EventOwnership = { user_id?: string | null, device_id?: string | null }

/**
 * 이벤트 수정/삭제 가능 여부 (순수 함수) — 본인 소유 항목만
 * - 본인 소유 또는 본인 기기 기록
 * - 소유자 미지정 레거시 기록: scope.canManageLegacy
 */
export function canModifyEvent(
  ev: EventOwnership,
  scope: DataScope,
  ownDeviceKeys: ReadonlySet<string>
): boolean {
  const owner = ev.user_id?.trim() || null
  if (owner === scope.userId) return true
  if (ev.device_id && ownDeviceKeys.has(ev.device_id.toLowerCase())) return true
  if (!owner) return scope.canManageLegacy
  return false
}

/**
 * 사진 수정/삭제 가능 여부 — 사진 소유자 본인만
 * - 소유자 미지정 레거시 사진은 연결된 이벤트의 수정 권한(eventModifiable)을 따름
 */
export function canModifyPhoto(photo: { user_id?: string | null }, scope: DataScope, eventModifiable: boolean): boolean {
  const owner = photo.user_id?.trim() || null
  if (owner) return owner === scope.userId
  return eventModifiable
}

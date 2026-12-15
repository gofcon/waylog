import { createHash } from 'node:crypto'
import { getDb } from './db'

export interface DefaultOrganizationUser {
  id: string
  name?: string | null
  email?: string | null
}

export interface DefaultOrganizationSpec {
  id: string
  memberId: string
  name: string
  slug: string
  metadata: string
}

/**
 * 사용자별 결정적(deterministic) 기본 개인 조직 스펙 생성
 * - 동일 userId에 대해 항상 같은 id / memberId / slug를 생성해 동시 요청 시 중복 생성 방지
 */
export function buildDefaultOrganizationSpec(user: DefaultOrganizationUser): DefaultOrganizationSpec {
  const hash = createHash('sha256').update(`glog-default-org:${user.id}`).digest('hex')
  const idPrefix = user.id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6)
  const slugSuffix = idPrefix ? `${idPrefix}-${hash.slice(0, 6)}` : hash.slice(0, 12)

  const trimmedName = (user.name || '').trim()
  const emailLocal = (user.email || '').split('@')[0]?.trim() || ''
  const displayName = trimmedName || emailLocal
  const name = displayName ? `${displayName}의 공간` : '개인 공간'

  return {
    id: `org_personal_${hash.slice(0, 16)}`,
    memberId: `mem_personal_${hash.slice(0, 16)}`,
    name,
    slug: `personal-${slugSuffix}`,
    metadata: JSON.stringify({ isDefault: true })
  }
}

/**
 * 사용자가 소속된 조직이 하나도 없으면 기본 개인 조직을 자동 생성(idempotent)하고,
 * 필요 시 현재 세션의 activeOrganizationId도 함께 설정한다.
 * - 이미 소속된 조직이 있으면 새 조직을 만들지 않고 첫 번째 소속 조직 ID를 반환한다.
 */
export async function ensureUserDefaultOrganization(
  user: DefaultOrganizationUser,
  sessionId?: string | null
): Promise<string> {
  const db = await getDb()

  const existingMembership = await db.get<{ organizationId: string }>(
    'SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt ASC LIMIT 1',
    [user.id]
  )

  let targetOrgId = existingMembership?.organizationId

  if (!targetOrgId) {
    const spec = buildDefaultOrganizationSpec(user)
    const nowIso = new Date().toISOString()

    await db.batch([
      {
        sql: `
          INSERT OR IGNORE INTO organization (id, name, slug, logo, createdAt, metadata)
          VALUES (?, ?, ?, NULL, ?, ?)
        `,
        args: [spec.id, spec.name, spec.slug, nowIso, spec.metadata]
      },
      {
        sql: `
          INSERT OR IGNORE INTO member (id, organizationId, userId, role, createdAt)
          VALUES (?, ?, ?, 'owner', ?)
        `,
        args: [spec.memberId, spec.id, user.id, nowIso]
      }
    ])

    targetOrgId = spec.id
  }

  if (sessionId && targetOrgId) {
    await db
      .run(
        'UPDATE session SET activeOrganizationId = ? WHERE id = ? AND activeOrganizationId IS NULL',
        [targetOrgId, sessionId]
      )
      .catch(() => undefined)
  }

  return targetOrgId
}

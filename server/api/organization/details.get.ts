import type { FamilyMember, OrganizationInvitation, OrganizationSummary } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { auth } from '../../utils/auth'
import { ensureUserDefaultOrganization } from '../../utils/organization'

export default defineEventHandler(async (event) => {
  const [db, session] = await Promise.all([
    getDb(),
    auth.api.getSession({ headers: event.headers }).catch(() => null)
  ])

  const currentUser = session?.user || null
  if (!currentUser) {
    return {
      isLoggedIn: false,
      currentUser: null,
      activeOrgId: null,
      activeOrg: null,
      myRole: null,
      organizations: [],
      createdCount: 0,
      maxLimit: 3,
      members: [],
      sentInvitations: [],
      receivedInvitations: []
    }
  }

  const userId = currentUser.id
  const userEmail = (currentUser.email || '').toLowerCase().trim()

  // 1. 내가 소속된 조직 목록 조회 (기존 무소속 계정은 기본 개인 조직 1회 자동 생성)
  const loadOrganizations = () => db.all<OrganizationSummary & { createdAt?: string, member_count?: number }>(
    `
    SELECT 
      o.id,
      o.name,
      o.slug,
      o.logo,
      o.createdAt,
      m.role,
      (SELECT COUNT(*) FROM member WHERE organizationId = o.id) as member_count
    FROM organization o
    JOIN member m ON o.id = m.organizationId
    WHERE m.userId = ?
    ORDER BY o.createdAt ASC
  `,
    [userId]
  )

  let organizations = await loadOrganizations()
  let activeOrgId = session?.session?.activeOrganizationId || null

  if (organizations.length === 0) {
    const defaultOrgId = await ensureUserDefaultOrganization(currentUser, session?.session?.id)
    organizations = await loadOrganizations()
    if (!activeOrgId) {
      activeOrgId = defaultOrgId
    }
  }

  // 2. 내가 생성한(소유한) 조직 개수 (organizations 결과에서 메모리 계산 — 별도 COUNT 쿼리 제거)
  const createdCount = organizations.filter(o => o.role === 'owner').length

  // 3. 현재 세션의 활성 조직 식별자
  let shouldPersistActiveOrg = false

  // 세션에 activeOrganizationId가 없거나 유효하지 않은데 소속된 조직이 있다면 첫 번째 조직을 기본 활성 조직으로 설정
  if ((!activeOrgId || !organizations.some(o => o.id === activeOrgId)) && organizations.length > 0) {
    activeOrgId = organizations[0]!.id
    shouldPersistActiveOrg = true
  }

  // 현재 활성 조직 정보
  const activeOrg = organizations.find(o => o.id === activeOrgId) || null
  const myRole = activeOrg ? activeOrg.role : null

  // 4 & 5. 멤버 목록, 발송 초대장, 수신 초대장(및 기본 활성 조직 저장)을 병렬 실행
  const [members, sentInvitations, receivedInvitations] = await Promise.all([
    activeOrgId
      ? db.all<FamilyMember & { member_since?: string }>(
          `
          SELECT 
            u.id,
            u.name,
            u.email,
            u.image,
            m.role,
            m.createdAt as member_since,
            (
              SELECT COUNT(*) 
              FROM user_devices 
              WHERE user_id = u.id AND (organization_id = ? OR organization_id IS NULL)
            ) as device_count
          FROM member m
          JOIN user u ON m.userId = u.id
          WHERE m.organizationId = ?
          ORDER BY 
            CASE m.role 
              WHEN 'owner' THEN 1 
              WHEN 'admin' THEN 2 
              ELSE 3 
            END,
            m.createdAt ASC
        `,
          [activeOrgId, activeOrgId]
        )
      : Promise.resolve<FamilyMember[]>([]),
    activeOrgId
      ? db.all<OrganizationInvitation & { status?: string, expiresAt?: string, createdAt?: string }>(
          `
          SELECT 
            i.id,
            i.email,
            i.role,
            i.status,
            i.expiresAt,
            i.createdAt,
            u.name as inviter_name,
            u.email as inviter_email
          FROM invitation i
          LEFT JOIN user u ON i.inviterId = u.id
          WHERE i.organizationId = ? AND i.status = 'pending'
          ORDER BY i.createdAt DESC
        `,
          [activeOrgId]
        )
      : Promise.resolve<OrganizationInvitation[]>([]),
    db.all<OrganizationInvitation & { organizationId?: string, status?: string, createdAt?: string }>(
      `
      SELECT 
        i.id,
        i.organizationId,
        i.email,
        i.role,
        i.status,
        i.createdAt,
        o.name as organization_name,
        o.slug as organization_slug,
        u.name as inviter_name,
        u.email as inviter_email
      FROM invitation i
      JOIN organization o ON i.organizationId = o.id
      LEFT JOIN user u ON i.inviterId = u.id
      WHERE LOWER(i.email) = ? AND i.status = 'pending'
      ORDER BY i.createdAt DESC
    `,
      [userEmail]
    ),
    shouldPersistActiveOrg
      ? db.run('UPDATE session SET activeOrganizationId = ? WHERE id = ?', [activeOrgId, session.session.id]).catch(() => undefined)
      : Promise.resolve(undefined)
  ])

  return {
    isLoggedIn: true,
    currentUser,
    activeOrgId,
    activeOrg,
    myRole,
    organizations,
    createdCount,
    maxLimit: 3,
    members,
    sentInvitations,
    receivedInvitations
  }
})

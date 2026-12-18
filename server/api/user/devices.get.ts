import { requireAuthSession } from '../../utils/security'
import type { FamilyMember, OrganizationSummary, UserDevice } from '#shared/types/domain'
import { getDb } from '../../utils/db'
import { ensureUserDefaultOrganization } from '../../utils/organization'
import { PERSONAL_COLOR_SQL } from '#shared/utils/personalColor'

export default defineEventHandler(async (event) => {
  const db = await getDb()
  const session = await requireAuthSession(event)

  let activeOrgId = session?.session?.activeOrganizationId || null
  if (!activeOrgId && session?.user) {
    activeOrgId = await ensureUserDefaultOrganization(session.user, session.session?.id).catch(() => null)
  }

  // 1. 기기 목록 조회 (사용자 및 조직 정보 JOIN)
  let devicesQuery = `
    SELECT 
      d.id,
      d.user_id,
      d.organization_id,
      d.owntracks_username,
      d.device_id,
      d.tracker_id,
      d.device_name,
      ${PERSONAL_COLOR_SQL} as color,
      d.ingest_token,
      d.created_at,
      u.name as user_name,
      u.email as user_email,
      u.image as user_image,
      o.name as organization_name
    FROM user_devices d
    LEFT JOIN user u ON d.user_id = u.id
    LEFT JOIN organization o ON d.organization_id = o.id
  `
  const queryParams: SqlArg[] = []

  if (activeOrgId) {
    devicesQuery += ` WHERE (d.organization_id = ? OR d.user_id IN (SELECT userId FROM member WHERE organizationId = ?))`
    queryParams.push(activeOrgId, activeOrgId)
  }

  devicesQuery += ` ORDER BY d.created_at ASC`
  const allDevices = await db.all<UserDevice & { user_email?: string, organization_name?: string | null }>(devicesQuery, queryParams)

  // 2. 멤버 목록 조회 (활성 조직이 있으면 조직 멤버, 없으면 전체 로컬 사용자)
  let familyMembers: (FamilyMember & { member_since?: string })[]
  if (activeOrgId) {
    familyMembers = await db.all<FamilyMember & { member_since?: string }>(`
      SELECT 
        u.id,
        u.name,
        u.email,
        u.image,
        m.role,
        m.createdAt as member_since,
        COUNT(d.id) as device_count
      FROM member m
      JOIN user u ON m.userId = u.id
      LEFT JOIN user_devices d ON u.id = d.user_id AND (d.organization_id = ? OR d.organization_id IS NULL)
      WHERE m.organizationId = ?
      GROUP BY u.id
      ORDER BY 
        CASE m.role 
          WHEN 'owner' THEN 1 
          WHEN 'admin' THEN 2 
          ELSE 3 
        END,
        u.createdAt ASC
    `, [activeOrgId, activeOrgId])
  } else {
    familyMembers = await db.all<FamilyMember>(`
      SELECT 
        u.id,
        u.name,
        u.email,
        u.image,
        'owner' as role,
        COUNT(d.id) as device_count
      FROM user u
      LEFT JOIN user_devices d ON u.id = d.user_id
      GROUP BY u.id
      ORDER BY u.createdAt ASC
    `)
  }

  const myUserId = session?.user?.id
  // 수신 토큰은 본인 기기에만 노출 (다른 구성원 기기는 토큰 제거)
  for (const d of allDevices) {
    if (d.user_id !== myUserId) d.ingest_token = null
  }
  const myDevices = myUserId ? allDevices.filter(d => d.user_id === myUserId) : []

  let activeOrg: OrganizationSummary | null = null
  if (activeOrgId) {
    activeOrg = (await db.get<OrganizationSummary>('SELECT * FROM organization WHERE id = ?', [activeOrgId])) || null
  }

  return {
    currentUser: session?.user || null,
    activeOrgId,
    activeOrg,
    myDevices,
    allDevices,
    familyMembers
  }
})

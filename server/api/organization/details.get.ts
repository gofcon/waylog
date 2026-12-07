import { getDb } from '../../utils/db';
import { auth } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const db = await getDb();
  let session: any = null;
  try {
    session = await auth.api.getSession({ headers: event.headers });
  } catch {
    session = null;
  }

  const currentUser = session?.user || null;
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
    };
  }

  const userId = currentUser.id;
  const userEmail = (currentUser.email || '').toLowerCase().trim();

  // 1. 내가 소속된 조직 목록 조회
  const organizations = await db.all<any>(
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
  );

  // 2. 내가 생성한(소유한) 조직 개수 (최대 3개 제한 확인용)
  const createdCountRow = await db.get<{ count: number }>(
    "SELECT COUNT(*) as count FROM member WHERE userId = ? AND role = 'owner'",
    [userId]
  );
  const createdCount = createdCountRow?.count || 0;

  // 3. 현재 세션의 활성 조직 식별자
  let activeOrgId = session?.session?.activeOrganizationId || null;
  
  // 세션에 activeOrganizationId가 없는데 소속된 조직이 있다면 첫 번째 조직을 기본 활성 조직으로 설정
  if (!activeOrgId && organizations.length > 0) {
    activeOrgId = organizations[0].id;
    try {
      await db.run('UPDATE session SET activeOrganizationId = ? WHERE id = ?', [activeOrgId, session.session.id]);
    } catch {
      // 무시
    }
  }

  // 현재 활성 조직 정보
  const activeOrg = organizations.find(o => o.id === activeOrgId) || null;
  const myRole = activeOrg ? activeOrg.role : null;

  // 4. 활성 조직의 멤버 목록 (소속 스마트폰 기기 정보 포함)
  let members: any[] = [];
  let sentInvitations: any[] = [];

  if (activeOrgId) {
    members = await db.all<any>(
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
    );

    sentInvitations = await db.all<any>(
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
    );
  }

  // 5. 나에게 도착한 초대장 목록 (내 이메일 주소로 수신된 대기 중인 초대)
  const receivedInvitations = await db.all<any>(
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
  );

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
  };
});

import { getDb } from '../../utils/db';
import { auth } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const db = getDb();
  let session: any = null;
  try {
    session = await auth.api.getSession({ headers: event.headers });
  } catch {
    session = null;
  }

  const activeOrgId = session?.session?.activeOrganizationId || null;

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
      d.color,
      d.created_at,
      u.name as user_name,
      u.email as user_email,
      u.image as user_image,
      o.name as organization_name
    FROM user_devices d
    LEFT JOIN user u ON d.user_id = u.id
    LEFT JOIN organization o ON d.organization_id = o.id
  `;
  const queryParams: any[] = [];

  if (activeOrgId) {
    devicesQuery += ` WHERE (d.organization_id = ? OR d.user_id IN (SELECT userId FROM member WHERE organizationId = ?))`;
    queryParams.push(activeOrgId, activeOrgId);
  }

  devicesQuery += ` ORDER BY d.created_at ASC`;
  const allDevices = db.prepare(devicesQuery).all(...queryParams) as any[];

  // 2. 멤버 목록 조회 (활성 조직이 있으면 조직 멤버, 없으면 전체 로컬 사용자)
  let familyMembers: any[] = [];
  if (activeOrgId) {
    familyMembers = db.prepare(`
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
    `).all(activeOrgId, activeOrgId) as any[];
  } else {
    familyMembers = db.prepare(`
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
    `).all() as any[];
  }

  const myUserId = session?.user?.id;
  const myDevices = myUserId ? allDevices.filter(d => d.user_id === myUserId) : [];

  let activeOrg: any = null;
  if (activeOrgId) {
    activeOrg = db.prepare('SELECT * FROM organization WHERE id = ?').get(activeOrgId);
  }

  return {
    currentUser: session?.user || null,
    activeOrgId,
    activeOrg,
    myDevices,
    allDevices,
    familyMembers
  };
});


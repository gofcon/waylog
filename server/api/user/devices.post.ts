import { randomUUID } from 'node:crypto';
import { getDb } from '../../utils/db';
import { auth } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const body = await readBody(event).catch(() => ({}));
  const db = getDb();

  let session: any = null;
  try {
    session = await auth.api.getSession({ headers: event.headers });
  } catch {
    session = null;
  }

  let targetUserId = session?.user?.id || body.user_id;

  // 로그인되지 않았고 전달된 user_id도 없는 경우
  if (!targetUserId) {
    const existingUser = db.prepare('SELECT id FROM user LIMIT 1').get() as { id: string } | undefined;
    if (existingUser) {
      targetUserId = existingUser.id;
    } else {
      // 첫 사용자를 임시로 생성
      const tempId = randomUUID();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt)
        VALUES (?, '가족 관리자', 'admin@lifelog.local', 1, ?, ?)
      `).run(tempId, now, now);
      targetUserId = tempId;
    }
  }

  const deviceId = (body.device_id || '').trim();
  const owntracksUsername = (body.owntracks_username || '').trim();
  const trackerId = (body.tracker_id || '').trim().toUpperCase();
  const deviceName = (body.device_name || '').trim() || `${owntracksUsername || '스마트폰'} (${deviceId || '기기'})`;
  const color = body.color || '#4f46e5';

  if (!owntracksUsername && !deviceId && !trackerId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'OwnTracks 사용자 이름 또는 기기 ID를 입력해주세요.'
    });
  }

  const id = body.id || randomUUID();
  const targetOrgId = body.organization_id !== undefined ? body.organization_id : (session?.session?.activeOrganizationId || null);

  // 1. TID 중복 검사 (단, 본인 기기 수정은 허용)
  if (trackerId) {
    let duplicateQuery = `
      SELECT d.*, u.name as user_name, u.email as user_email
      FROM user_devices d
      LEFT JOIN user u ON d.user_id = u.id
      WHERE UPPER(d.tracker_id) = ? AND d.id != ?
    `;
    const params: any[] = [trackerId, id];

    if (targetOrgId) {
      duplicateQuery += ` AND (d.organization_id = ? OR d.user_id IN (SELECT userId FROM member WHERE organizationId = ?))`;
      params.push(targetOrgId, targetOrgId);
    }

    const duplicate = db.prepare(duplicateQuery).get(...params) as any;
    if (duplicate) {
      throw createError({
        statusCode: 409,
        statusMessage: `이미 등록된 트래커 ID(TID)입니다. '${trackerId}'는 '${duplicate.device_name}'(${duplicate.user_name || duplicate.user_email || '다른 구성원'}) 기기에서 이미 사용 중입니다. 스마트폰 OwnTracks 앱 설정(Identification > Tracker ID)에서 다른 2자리 TID를 지정해주세요.`
      });
    }
  }

  // 2. Username + Device ID 조합 중복 검사
  if (owntracksUsername && deviceId) {
    let duplicateDeviceQuery = `
      SELECT d.*, u.name as user_name, u.email as user_email
      FROM user_devices d
      LEFT JOIN user u ON d.user_id = u.id
      WHERE LOWER(d.owntracks_username) = ? AND LOWER(d.device_id) = ? AND d.id != ?
    `;
    const devParams: any[] = [owntracksUsername.toLowerCase(), deviceId.toLowerCase(), id];

    if (targetOrgId) {
      duplicateDeviceQuery += ` AND (d.organization_id = ? OR d.user_id IN (SELECT userId FROM member WHERE organizationId = ?))`;
      devParams.push(targetOrgId, targetOrgId);
    }

    const dupDevice = db.prepare(duplicateDeviceQuery).get(...devParams) as any;
    if (dupDevice) {
      throw createError({
        statusCode: 409,
        statusMessage: `이미 등록된 기기 식별자입니다. '${owntracksUsername}/${deviceId}' 조합은 '${dupDevice.device_name}'(${dupDevice.user_name || dupDevice.user_email || '다른 구성원'}) 기기에서 사용 중입니다.`
      });
    }
  }

  // 기존 등록 여부 확인
  const existing = db.prepare('SELECT id FROM user_devices WHERE id = ?').get(id) as { id: string } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE user_devices
      SET user_id = ?, organization_id = ?, owntracks_username = ?, device_id = ?, tracker_id = ?, device_name = ?, color = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(targetUserId, targetOrgId, owntracksUsername, deviceId, trackerId, deviceName, color, id);
  } else {
    db.prepare(`
      INSERT INTO user_devices (id, user_id, organization_id, owntracks_username, device_id, tracker_id, device_name, color)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, targetUserId, targetOrgId, owntracksUsername, deviceId, trackerId, deviceName, color);
  }

  return {
    success: true,
    message: '기기 식별자가 성공적으로 등록되었습니다.',
    device: {
      id,
      user_id: targetUserId,
      owntracks_username: owntracksUsername,
      device_id: deviceId,
      tracker_id: trackerId,
      device_name: deviceName,
      color
    }
  };
});

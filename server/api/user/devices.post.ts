import { randomUUID } from 'node:crypto'
import { MAX_OWNTRACKS_WAYPOINTS } from '#shared/utils/owntracksConfig'
import { getDb } from '../../utils/db'
import { ensureUserDefaultOrganization } from '../../utils/organization'
import { isOrgAdminOrOwner, requireAuthSession } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { registerDeviceSchema } from '#shared/schemas/devices'
import { apiError } from '../../utils/apiError'
import { generateDeviceIngestToken } from '../../utils/deviceToken'
import { resolvePersonalColor } from '#shared/utils/personalColor'

async function isOrgMember(db: Awaited<ReturnType<typeof getDb>>, userId: string, orgId: string): Promise<boolean> {
  return Boolean(await db.get('SELECT 1 AS ok FROM member WHERE userId = ? AND organizationId = ?', [userId, orgId]))
}

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBodyWith(event, registerDeviceSchema)
  const db = await getDb()

  let targetOrgId = body.organization_id !== undefined ? body.organization_id : (session?.session?.activeOrganizationId || null)
  if (!targetOrgId && body.organization_id === undefined) {
    targetOrgId = await ensureUserDefaultOrganization(session.user, session.session?.id).catch(() => null)
  }

  // 등록 조직은 요청 사용자가 소속된 조직이어야 함
  if (targetOrgId && !(await isOrgMember(db, session.user.id, targetOrgId))) {
    throw apiError(403, 'DEVICE_ORG_NOT_MEMBER', '소속되지 않은 조직에는 기기를 등록할 수 없습니다.')
  }

  // 조직 관리자가 같은 조직 구성원의 기기를 등록하는 경우가 아니면 항상 로그인 사용자 본인 ID로 강제
  let targetUserId = session.user.id
  if (body.user_id && body.user_id !== session.user.id) {
    const canManage = Boolean(targetOrgId)
      && (await isOrgAdminOrOwner(session.user.id, targetOrgId))
      && (await isOrgMember(db, body.user_id, targetOrgId!))
    if (!canManage) {
      throw apiError(403, 'DEVICE_NOT_MANAGER', '다른 사용자의 기기를 등록하거나 수정할 권한이 없습니다.')
    }
    targetUserId = body.user_id
  }

  const deviceId = body.device_id
  const owntracksUsername = body.owntracks_username
  const trackerId = body.tracker_id.toUpperCase()
  const deviceName = body.device_name || `${owntracksUsername || '스마트폰'} (${deviceId || '기기'})`
  // 기기 색 열은 예전 값 호환용: 화면은 사용자 개인 색(user.color)을 씀 → 주인의 개인 색으로 맞춰 둠
  let color = body.color
  if (!color) {
    const owner = await db.get<{ color?: string | null }>('SELECT color FROM user WHERE id = ?', [targetUserId])
    const latestDevice = await db.get<{ color?: string | null }>(
      'SELECT color FROM user_devices WHERE user_id = ? AND color IS NOT NULL AND TRIM(color) != \'\' ORDER BY created_at DESC LIMIT 1',
      [targetUserId]
    )
    color = resolvePersonalColor(owner?.color, latestDevice?.color)
  }

  if (!owntracksUsername && !deviceId && !trackerId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'OwnTracks 사용자 이름 또는 기기 ID를 입력해주세요.'
    })
  }

  const id = body.id || randomUUID()

  // 1. TID 중복 검사 (단, 본인 기기 수정은 허용)
  if (trackerId) {
    let duplicateQuery = `
      SELECT d.*, u.name as user_name, u.email as user_email
      FROM user_devices d
      LEFT JOIN user u ON d.user_id = u.id
      WHERE UPPER(d.tracker_id) = ? AND d.id != ?
    `
    const params: SqlArg[] = [trackerId, id]

    if (targetOrgId) {
      duplicateQuery += ` AND (d.organization_id = ? OR d.user_id IN (SELECT userId FROM member WHERE organizationId = ?))`
      params.push(targetOrgId, targetOrgId)
    }

    const duplicate = await db.get<{ device_name?: string, user_name?: string, user_email?: string }>(duplicateQuery, params)
    if (duplicate) {
      throw createError({
        statusCode: 409,
        statusMessage: `이미 등록된 트래커 ID(TID)입니다. '${trackerId}'는 '${duplicate.device_name}'(${duplicate.user_name || duplicate.user_email || '다른 구성원'}) 기기에서 이미 사용 중입니다. 스마트폰 OwnTracks 앱 설정(Identification > Tracker ID)에서 다른 2자리 TID를 지정해주세요.`
      })
    }
  }

  // 2. 기기 ID는 전체 사용자 기준으로 유일해야 함 (다른 사용자의 기기를 본인 기기로 등록해 기록을 가로채는 것 방지)
  if (deviceId) {
    const takenByOther = await db.get<{ id: string }>(
      'SELECT id FROM user_devices WHERE LOWER(device_id) = ? AND id != ? AND user_id != ? LIMIT 1',
      [deviceId.toLowerCase(), id, targetUserId]
    )
    if (takenByOther) {
      throw apiError(409, 'DEVICE_ID_TAKEN', `이미 다른 사용자가 등록한 기기 ID입니다. ('${deviceId}')`, { deviceId })
    }
  }

  // 3. Username + Device ID 조합 중복 검사
  if (owntracksUsername && deviceId) {
    let duplicateDeviceQuery = `
      SELECT d.*, u.name as user_name, u.email as user_email
      FROM user_devices d
      LEFT JOIN user u ON d.user_id = u.id
      WHERE LOWER(d.owntracks_username) = ? AND LOWER(d.device_id) = ? AND d.id != ?
    `
    const devParams: SqlArg[] = [owntracksUsername.toLowerCase(), deviceId.toLowerCase(), id]

    if (targetOrgId) {
      duplicateDeviceQuery += ` AND (d.organization_id = ? OR d.user_id IN (SELECT userId FROM member WHERE organizationId = ?))`
      devParams.push(targetOrgId, targetOrgId)
    }

    const dupDevice = await db.get<{ device_name?: string, user_name?: string, user_email?: string }>(duplicateDeviceQuery, devParams)
    if (dupDevice) {
      throw createError({
        statusCode: 409,
        statusMessage: `이미 등록된 기기 식별자입니다. '${owntracksUsername}/${deviceId}' 조합은 '${dupDevice.device_name}'(${dupDevice.user_name || dupDevice.user_email || '다른 구성원'}) 기기에서 사용 중입니다.`
      })
    }
  }

  // 기존 등록 여부 확인
  const existing = await db.get<{ id: string, user_id: string, organization_id: string | null }>(
    'SELECT id, user_id, organization_id FROM user_devices WHERE id = ?',
    [id]
  )

  if (existing) {
    const canEdit = existing.user_id === session.user.id || (await isOrgAdminOrOwner(session.user.id, existing.organization_id))
    if (!canEdit) {
      throw createError({
        statusCode: 403,
        statusMessage: '이 기기 정보를 수정할 권한이 없습니다.'
      })
    }
    await db.run(
      `
      UPDATE user_devices
      SET user_id = ?, organization_id = ?, owntracks_username = ?, device_id = ?, tracker_id = ?, device_name = ?, color = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
      [targetUserId, targetOrgId, owntracksUsername, deviceId, trackerId, deviceName, color, id]
    )
  } else {
    await db.run(
      `
      INSERT INTO user_devices (id, user_id, organization_id, owntracks_username, device_id, tracker_id, device_name, color, ingest_token)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [id, targetUserId, targetOrgId, owntracksUsername, deviceId, trackerId, deviceName, color, generateDeviceIngestToken()]
    )
  }

  // 기기 등록 시 활성 조직 관리자가 공유해둔 주요 장소(커스텀)를 사용자 OwnTracks 주요 장소에 자동 추가
  // (이미 사용자가 개별 OFF(0)한 항목은 INSERT OR IGNORE로 존중)
  let syncedOrgPlacesCount = 0
  if (targetOrgId) {
    const orgSharedPlaces = await db.all<{ id: number }>(
      `
      SELECT id
      FROM location_cache
      WHERE organization_id = ?
        AND source = 'custom'
      ORDER BY updated_at DESC, id DESC
      LIMIT ?
    `,
      [targetOrgId, MAX_OWNTRACKS_WAYPOINTS]
    )

    if (orgSharedPlaces.length > 0) {
      await db.batch(
        orgSharedPlaces.map(place => ({
          sql: `
            INSERT OR IGNORE INTO user_owntracks_places (user_id, location_id, enabled, created_at)
            VALUES (?, ?, 1, CURRENT_TIMESTAMP)
          `,
          args: [targetUserId, place.id]
        }))
      )
      syncedOrgPlacesCount = orgSharedPlaces.length
    }
  }

  return {
    success: true,
    message: syncedOrgPlacesCount > 0
      ? `기기 식별자가 등록되었습니다. 조직 주요 장소 ${syncedOrgPlacesCount}곳이 자동 포함되었습니다.`
      : '기기 식별자가 성공적으로 등록되었습니다.',
    syncedOrgPlacesCount,
    device: {
      id,
      user_id: targetUserId,
      owntracks_username: owntracksUsername,
      device_id: deviceId,
      tracker_id: trackerId,
      device_name: deviceName,
      color
    }
  }
})

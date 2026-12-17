import { z } from 'zod'
import { getDb } from '../../../../utils/db'
import { ensureDeviceIngestToken } from '../../../../utils/deviceToken'
import { apiError } from '../../../../utils/apiError'
import { isOrgAdminOrOwner, requireAuthSession } from '../../../../utils/security'
import { readBodyWith } from '../../../../utils/validation'

const bodySchema = z.object({ regenerate: z.boolean().optional().default(false) })

/**
 * 기기 OwnTracks 수신 토큰 조회·발급·재발급 (POST /api/user/devices/:id/token)
 * - 기기 소유자 본인 또는 기기 소속 조직의 owner/admin (대리 등록·설치 지원)
 * - regenerate: true 면 기존 토큰은 즉시 무효 (분실·교체 시)
 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const id = getRouterParam(event, 'id') || ''
  const { regenerate } = await readBodyWith(event, bodySchema)

  const db = await getDb()
  const device = await db.get<{ id: string, user_id: string, organization_id: string | null }>(
    'SELECT id, user_id, organization_id FROM user_devices WHERE id = ?',
    [id]
  )
  if (!device) {
    throw apiError(404, 'DEVICE_NOT_FOUND', '해당 기기를 찾을 수 없습니다.')
  }
  const isOwner = device.user_id === session.user.id
  if (!isOwner && !(await isOrgAdminOrOwner(session.user.id, device.organization_id))) {
    throw apiError(403, 'DEVICE_NOT_MANAGER', '다른 사용자의 기기를 등록하거나 수정할 권한이 없습니다.')
  }

  const token = await ensureDeviceIngestToken(db, device.id, { regenerate })
  return { success: true, deviceId: device.id, token, regenerated: regenerate }
})

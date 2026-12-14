import { getDb } from '../../../utils/db'
import { isOrgAdminOrOwner, requireAuthSession } from '../../../utils/security'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const id = getRouterParam(event, 'id') || (getQuery(event).id as string)
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '기기 식별자(ID)가 필요합니다.' })
  }

  const db = await getDb()

  // 기기 정보 확인
  const device = await db.get<{ id: string, user_id: string, organization_id: string | null }>('SELECT * FROM user_devices WHERE id = ?', [id])
  if (!device) {
    throw createError({ statusCode: 404, statusMessage: '해당 기기를 찾을 수 없습니다.' })
  }

  // 소유자 본인 또는 소속 조직의 owner/admin만 삭제 허용
  const isOwner = device.user_id === session.user.id
  const isAdmin = await isOrgAdminOrOwner(session.user.id, device.organization_id)
  if (!isOwner && !isAdmin) {
    throw createError({
      statusCode: 403,
      statusMessage: '이 기기를 삭제할 권한이 없습니다.'
    })
  }

  // 기기 연동 해제 (삭제)
  const res = await db.run('DELETE FROM user_devices WHERE id = ?', [id])

  return {
    success: res.changes > 0,
    message: res.changes > 0 ? '기기 연동이 성공적으로 해제되었습니다.' : '기기를 찾을 수 없습니다.'
  }
})

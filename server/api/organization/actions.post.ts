import { getDb } from '../../utils/db'
import { auth } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const body = await readBody(event).catch(() => ({}))
  const action = body.action as string // 'create' | 'set_active' | 'invite' | 'accept' | 'reject' | 'cancel' | 'remove_member'

  let session: Awaited<ReturnType<typeof auth.api.getSession>>
  try {
    session = await auth.api.getSession({ headers: event.headers })
  } catch {
    session = null
  }

  if (!session?.user) {
    throw createError({
      statusCode: 401,
      statusMessage: '로그인이 필요합니다.'
    })
  }

  const db = await getDb()
  const userId = session.user.id

  try {
    switch (action) {
      // 1. 새 조직 생성 (최대 3개 제한 적용)
      case 'create': {
        const name = (body.name || '').trim()
        let slug = (body.slug || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-')
        if (!name) {
          throw createError({ statusCode: 400, statusMessage: '조직 이름을 입력해주세요.' })
        }
        if (!slug) {
          slug = `org-${Date.now().toString(36)}`
        }

        // 내가 소유한 조직 개수 직접 사전 검사
        const ownerCountRow = await db.get<{ count: number }>(
          'SELECT COUNT(*) as count FROM member WHERE userId = ? AND role = \'owner\'',
          [userId]
        )
        if ((ownerCountRow?.count || 0) >= 3) {
          throw createError({
            statusCode: 400,
            statusMessage: '조직은 최대 3개까지만 생성할 수 있습니다.'
          })
        }

        const org = await auth.api.createOrganization({
          body: {
            name,
            slug
          },
          headers: event.headers
        })

        // 생성한 조직을 활성 조직으로 자동 지정
        if (org?.id) {
          await auth.api.setActiveOrganization({
            body: { organizationId: org.id },
            headers: event.headers
          })
        }

        return {
          success: true,
          message: `"${name}" 조직이 성공적으로 생성되었습니다.`,
          organization: org
        }
      }

      // 2. 활성 조직 전환
      case 'set_active': {
        const organizationId = body.organizationId
        if (!organizationId) {
          throw createError({ statusCode: 400, statusMessage: '조직 식별자가 필요합니다.' })
        }

        // 해당 조직의 멤버인지 검증
        const isMember = await db.get(
          'SELECT id FROM member WHERE organizationId = ? AND userId = ?',
          [organizationId, userId]
        )
        if (!isMember) {
          throw createError({ statusCode: 403, statusMessage: '해당 조직의 멤버가 아닙니다.' })
        }

        await auth.api.setActiveOrganization({
          body: { organizationId },
          headers: event.headers
        })

        return {
          success: true,
          message: '활성 조직이 전환되었습니다.'
        }
      }

      // 3. 멤버 초대장 발송
      case 'invite': {
        const organizationId = body.organizationId || session.session.activeOrganizationId
        const email = (body.email || '').trim().toLowerCase()
        const role = body.role || 'member' // 'member' | 'admin'

        if (!organizationId) {
          throw createError({ statusCode: 400, statusMessage: '조직 식별자가 필요합니다.' })
        }
        if (!email || !email.includes('@')) {
          throw createError({ statusCode: 400, statusMessage: '올바른 이메일 주소를 입력해주세요.' })
        }

        // 이미 멤버인지 확인
        const existingMember = await db.get(
          `
          SELECT m.id 
          FROM member m 
          JOIN user u ON m.userId = u.id 
          WHERE m.organizationId = ? AND LOWER(u.email) = ?
        `,
          [organizationId, email]
        )
        if (existingMember) {
          throw createError({ statusCode: 400, statusMessage: '해당 이메일의 사용자는 이미 이 조직의 멤버입니다.' })
        }

        // 이미 발송된 대기 중인 초대장이 있는지 확인
        const existingInvite = await db.get(
          'SELECT id FROM invitation WHERE organizationId = ? AND LOWER(email) = ? AND status = \'pending\'',
          [organizationId, email]
        )
        if (existingInvite) {
          throw createError({ statusCode: 400, statusMessage: '이미 대기 중인 초대장이 발송되어 있습니다.' })
        }

        const invite = await auth.api.createInvitation({
          body: {
            organizationId,
            email,
            role
          },
          headers: event.headers
        })

        return {
          success: true,
          message: `${email}님에게 초대장이 발송되었습니다.`,
          invitation: invite
        }
      }

      // 4. 초대장 수락
      case 'accept': {
        const invitationId = body.invitationId
        if (!invitationId) {
          throw createError({ statusCode: 400, statusMessage: '초대장 식별자가 필요합니다.' })
        }

        const res = await auth.api.acceptInvitation({
          body: { invitationId },
          headers: event.headers
        })

        // 수락한 조직의 ID 확인 후 활성 조직으로 설정
        const invRow = await db.get<{ organizationId: string }>(
          'SELECT organizationId FROM invitation WHERE id = ?',
          [invitationId]
        )
        if (invRow?.organizationId) {
          try {
            await auth.api.setActiveOrganization({
              body: { organizationId: invRow.organizationId },
              headers: event.headers
            })
          } catch {
            // 무시
          }
        }

        return {
          success: true,
          message: '초대를 수락하여 조직에 참여했습니다.',
          result: res
        }
      }

      // 5. 초대장 거절
      case 'reject': {
        const invitationId = body.invitationId
        if (!invitationId) {
          throw createError({ statusCode: 400, statusMessage: '초대장 식별자가 필요합니다.' })
        }

        const res = await auth.api.rejectInvitation({
          body: { invitationId },
          headers: event.headers
        })

        return {
          success: true,
          message: '초대를 거절했습니다.',
          result: res
        }
      }

      // 6. 보낸 초대 취소
      case 'cancel': {
        const invitationId = body.invitationId
        if (!invitationId) {
          throw createError({ statusCode: 400, statusMessage: '초대장 식별자가 필요합니다.' })
        }

        const res = await auth.api.cancelInvitation({
          body: { invitationId },
          headers: event.headers
        })

        return {
          success: true,
          message: '초대장을 취소했습니다.',
          result: res
        }
      }

      // 7. 멤버 추방 (Owner/Admin 전용)
      case 'remove_member': {
        const organizationId = body.organizationId || session.session.activeOrganizationId
        const targetUserId = body.userId

        if (!organizationId || !targetUserId) {
          throw createError({ statusCode: 400, statusMessage: '조직 및 대상 사용자 식별자가 필요합니다.' })
        }

        // 대상 사용자의 member ID 확인
        const memberRow = await db.get<{ id: string, role: string }>(
          'SELECT id, role FROM member WHERE organizationId = ? AND userId = ?',
          [organizationId, targetUserId]
        )
        if (!memberRow) {
          throw createError({ statusCode: 404, statusMessage: '해당 멤버를 찾을 수 없습니다.' })
        }

        if (memberRow.role === 'owner') {
          throw createError({ statusCode: 400, statusMessage: '조직 소유자는 제거할 수 없습니다.' })
        }

        await auth.api.removeMember({
          body: {
            memberIdOrEmail: memberRow.id,
            organizationId
          },
          headers: event.headers
        })

        return {
          success: true,
          message: '멤버를 조직에서 제외했습니다.'
        }
      }

      default:
        throw createError({ statusCode: 400, statusMessage: `알 수 없는 액션입니다: ${action}` })
    }
  } catch (err: unknown) {
    const e = err as { body?: { message?: string }, statusMessage?: string, statusCode?: number, message?: string }
    // Better-Auth 에러 포맷 변환
    const msg = e.body?.message || e.statusMessage || e.message || '요청 처리 중 오류가 발생했습니다.'
    if (msg.includes('maximum number of organizations') || msg.includes('MAXIMUM_NUMBER')) {
      throw createError({
        statusCode: 400,
        statusMessage: '조직은 최대 3개까지만 생성할 수 있습니다.'
      })
    }
    throw createError({
      statusCode: e.statusCode || 500,
      statusMessage: msg
    })
  }
})

/**
 * 조직(가족) 관리 API — POST /api/organization/actions 의 액션별 호출을 한곳에
 * - 요청 형식은 서버와 같은 zod 스키마(shared/schemas/organization.ts)에서 타입을 가져옴
 * - 오류 알림은 호출하는 화면에서 notify.fromError 로 처리 (제목이 화면마다 다름)
 */
import type { z } from 'zod'
import type { organizationActionSchema } from '#shared/schemas/organization'

type OrganizationActionBody = z.input<typeof organizationActionSchema>

interface OrganizationActionResult {
  success: boolean
  message: string
}

export function useOrganizationApi() {
  const run = (body: OrganizationActionBody) =>
    $fetch<OrganizationActionResult>('/api/organization/actions', { method: 'POST', body })

  return {
    create: (name: string, slug: string) => run({ action: 'create', name, slug }),
    setActive: (organizationId: string) => run({ action: 'set_active', organizationId }),
    invite: (organizationId: string | null | undefined, email: string, role: 'member' | 'admin') =>
      run({ action: 'invite', organizationId: organizationId || undefined, email, role }),
    acceptInvitation: (invitationId: string) => run({ action: 'accept', invitationId }),
    rejectInvitation: (invitationId: string) => run({ action: 'reject', invitationId }),
    cancelInvitation: (invitationId: string) => run({ action: 'cancel', invitationId }),
    removeMember: (organizationId: string | null | undefined, userId: string) =>
      run({ action: 'remove_member', organizationId: organizationId || undefined, userId })
  }
}

import { z } from 'zod'

const optionalId = z.string().trim().min(1).max(200).optional()

export const ORGANIZATION_ACTIONS = ['create', 'set_active', 'invite', 'accept', 'reject', 'cancel', 'remove_member'] as const

export const organizationActionSchema = z.object({
  action: z.enum(ORGANIZATION_ACTIONS),
  name: z.string().trim().max(100).optional(),
  slug: z.string().trim().max(100).optional(),
  organizationId: optionalId,
  invitationId: optionalId,
  userId: optionalId,
  email: z.string().trim().toLowerCase().max(320).optional(),
  role: z.enum(['member', 'admin']).optional()
})

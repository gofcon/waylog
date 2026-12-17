import { z } from 'zod'
import { idSchema } from './common.ts'

export const updatePhotoSchema = z.object({
  caption: z.string().trim().max(300).optional(),
  eventId: idSchema.optional(),
  isShared: z.boolean().optional()
})

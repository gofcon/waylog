import { z } from 'zod'
import { dateStrSchema, idSchema } from './common.ts'

export const updatePhotoSchema = z.object({
  caption: z.string().trim().max(300).optional(),
  eventId: idSchema.optional(),
  isShared: z.boolean().optional()
})

/** R2/S3 사용자 Prefix 스캔 */
export const scanS3PhotosSchema = z.object({
  date: z.union([dateStrSchema, z.literal('')]).optional().default(''),
  eventId: z.string().trim().max(200).optional().default(''),
  keys: z.array(z.string().trim().min(1).max(1024)).max(2000).optional().default([]),
  maxFiles: z.coerce.number().optional()
})

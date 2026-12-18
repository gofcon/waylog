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

/** 직접 업로드(presign) 후 등록 완료 — 항목별 세부 검증은 핸들러에서 (objectKey 접두사 등) */
export const completePhotosSchema = z.object({
  items: z.array(z.object({
    photoId: z.string().trim().max(64).optional(),
    objectKey: z.string().trim().min(1).max(1024),
    fileName: z.string().max(255).optional(),
    mimeType: z.string().max(80).optional(),
    fileSize: z.coerce.number().nonnegative().optional(),
    lat: z.coerce.number().min(-90).max(90).nullable().optional(),
    lng: z.coerce.number().min(-180).max(180).nullable().optional(),
    takenAt: z.string().max(40).nullable().optional(),
    caption: z.string().max(300).optional()
  })).min(1, '완료 처리할 사진 목록(items)이 필요합니다.').max(30, '한 번에 최대 30장까지 등록할 수 있습니다.'),
  eventId: z.string().trim().max(200).optional().default(''),
  date: z.string().trim().max(10).optional().default('')
})

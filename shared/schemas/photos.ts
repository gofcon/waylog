import { z } from 'zod'
import { idSchema } from './common.ts'

export const updatePhotoSchema = z.object({
  caption: z.string().trim().max(300).optional(),
  /** 붙일 장소. null 이면 장소에서 뗌 (사진은 남음) */
  eventId: idSchema.nullable().optional(),
  isShared: z.boolean().optional()
})

/** 저장소의 사진을 고른 장소에 붙임 */
export const attachPhotosSchema = z.object({
  eventId: idSchema,
  keys: z.array(z.string().trim().min(1).max(1024)).min(1).max(2000)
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
  eventId: z.string().trim().max(200).optional().default('')
})

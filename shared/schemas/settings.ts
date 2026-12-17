import { z } from 'zod'
import { latSchema, lngSchema } from './common.ts'

/** 개인 웹훅(지출·사진) 토큰 설정 */
export const webhookToggleSchema = z.object({
  enabled: z.boolean().optional(),
  regenerate: z.boolean().optional()
})

export const whatsappLinkSchema = z.object({
  phoneNumber: z.string().trim().max(30).optional(),
  enabled: z.boolean().optional()
})

export const telegramLinkSchema = z.object({
  chatId: z.string().trim().max(40).optional(),
  enabled: z.boolean().optional()
})

const placeIdSchema = z.coerce.number().int('유효한 장소 ID가 필요합니다.').positive('유효한 장소 ID가 필요합니다.')

export const placeExportToggleSchema = z.object({ id: placeIdSchema, enabled: z.boolean() })
export const placeShareToggleSchema = z.object({ id: placeIdSchema, shared: z.boolean() })

export const createPlaceSchema = z.object({
  title: z.string().trim().min(1, '장소 표시명(title)을 입력해주세요.').max(200),
  address: z.string().trim().max(500).default(''),
  lat: latSchema,
  lng: lngSchema,
  radius: z.unknown().optional()
})

export const kakaoKeyTestSchema = z.object({
  apiKey: z.string().trim().max(200).default('')
})

/** 장소 가져오기: 지도 공유 링크 또는 파일 내용 (Vercel 4.5MB 본문 제한 이내) */
export const importPlacesSchema = z.object({
  url: z.string().trim().max(2000).default(''),
  fileContent: z.string().max(4_000_000).optional(),
  fileName: z.string().trim().max(255).default('')
})

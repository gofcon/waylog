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
  fileName: z.string().trim().max(255).default(''),
  groupName: z.string().trim().max(40).default(''),
  radius: z.coerce.number().int().min(10).max(1000).default(30)
})

const placeGroupUidSchema = z.string().trim().min(1).max(64)
const placeGroupNameSchema = z.string().trim().min(1, '묶음 이름을 입력해주세요.').max(40)
const placeIdsSchema = z.array(z.coerce.number().int().positive()).max(5000)

/** 장소 묶음 만들기 (고른 장소를 바로 넣을 수 있음) */
export const createPlaceGroupSchema = z.object({ name: placeGroupNameSchema, placeIds: placeIdsSchema.default([]) })

/** 장소 묶음 고치기: 이름 · 넣을 장소 · 뺄 장소 */
export const updatePlaceGroupSchema = z.object({
  uid: placeGroupUidSchema,
  name: placeGroupNameSchema.optional(),
  addIds: placeIdsSchema.default([]),
  removeIds: placeIdsSchema.default([])
})

/** 장소 묶음 삭제 */
export const deletePlaceGroupSchema = z.object({ uid: placeGroupUidSchema })

/** 장소 삭제: id 목록 또는 좌표 키 목록 (단건 id / coord_key 도 허용) */
export const deletePlacesSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).max(5000).optional(),
  id: z.coerce.number().int().positive().optional(),
  coord_keys: z.array(z.string().trim().min(1).max(100)).max(5000).optional(),
  coord_key: z.string().trim().max(100).optional()
})

/** 결제 알림 파싱 테스트 */
export const expenseTestSchema = z.object({
  mode: z.enum(['preview', 'save']).optional().default('preview'),
  rawText: z.string().trim().max(5000).optional().default(''),
  notificationTitle: z.string().trim().max(500).optional().default(''),
  appName: z.string().trim().max(100).optional().default(''),
  timestamp: z.string().trim().max(40).optional()
})

/** 위치 동기화(중계기 + 직접 수신) — url/token 을 비우면 저장된 설정 사용 */
export const relaySyncSchema = z.object({
  url: z.string().trim().max(500).nullish().transform(v => v || ''),
  token: z.string().trim().max(500).nullish().transform(v => v || ''),
  date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)'), z.literal('')]).nullish().transform(v => v || ''),
  since: z.string().trim().max(40).nullish().transform(v => v || ''),
  fullSync: z.boolean().optional().default(false)
})

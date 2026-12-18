import { z } from 'zod'
import {
  dateStrSchema,
  idListSchema,
  idSchema,
  latSchema,
  lngSchema,
  nullableLatSchema,
  nullableLngSchema,
  nullableNumberSchema
} from './common.ts'

/** 수동 입력 화면(AddEventModal)에서 고를 수 있는 소스 */
export const MANUAL_EVENT_SOURCES = ['manual', 'card', 'timeline', 'chrome'] as const

export const createEventSchema = z.object({
  id: idSchema.optional(),
  journal_date: dateStrSchema,
  timestamp: z.string().trim().max(40).optional(),
  source: z.enum(MANUAL_EVENT_SOURCES).default('manual'),
  category: z.string().trim().min(1).max(40).default('custom'),
  title: z.string().trim().min(1, '제목을 입력해주세요.').max(300),
  // 공유로 받은 AI 대화 본문까지 담을 수 있게 넉넉히
  description: z.string().max(20000).default(''),
  amount: nullableNumberSchema.optional(),
  lat: nullableLatSchema.optional(),
  lng: nullableLngSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  metadata_json: z.string().max(20000).optional()
})

/** 부분 수정: 보내지 않은 필드(undefined)는 기존 값 유지, amount/custom_title 은 null 로 비우기 가능 */
export const updateEventSchema = z.object({
  custom_title: z.string().max(300).nullable().optional(),
  title: z.string().trim().max(300).optional(),
  // 내보내기로 가져온 AI 대화(하루치 대화 전체)도 수정할 수 있게 가져오기 한도와 맞춤
  description: z.string().max(200000).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  timestamp: z.string().trim().min(1).max(40).optional(),
  amount: nullableNumberSchema.optional(),
  is_shared: z.boolean().optional()
})

export const updateEventLocationSchema = z.object({
  id: idSchema,
  lat: latSchema,
  lng: lngSchema
})

export const eventIdsBodySchema = z.object({ ids: idListSchema })
export const applyEventsBodySchema = z.object({ eventIds: idListSchema })

/** 메시지·카드내역·메모 ↔ 방문 노드 수동 연결 (null = 연결 해제, 이후 자동 연결도 하지 않음) */
export const nodeLinkBodySchema = z.object({
  nodeEventId: idSchema.nullable()
})

/** 기존 기록을 방문 노드에 자동 연결 (date 가 없으면 내 기록이 있는 모든 날짜, from 이 있으면 from ~ date 의 날짜별로) */
export const autoLinkNodesBodySchema = z.object({
  date: dateStrSchema.optional(),
  from: dateStrSchema.optional()
})

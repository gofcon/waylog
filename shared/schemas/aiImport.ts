import { z } from 'zod'
import { dateStrSchema } from './common.ts'
import { AI_EXPORT_MAX_DESCRIPTION } from '../utils/aiExport.ts'

/** AI 대화 내보내기 가져오기: 브라우저에서 파싱한 기록 묶음 (shared/utils/aiExport.ts) */
export const aiImportRecordSchema = z.object({
  key: z.string().min(1).max(300),
  service: z.enum(['claude', 'chatgpt']),
  conversationId: z.string().min(1).max(200),
  date: dateStrSchema,
  timestamp: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(AI_EXPORT_MAX_DESCRIPTION),
  url: z.string().url().max(500),
  questionCount: z.number().int().min(0),
  answerCount: z.number().int().min(0)
})

export const aiImportSchema = z.object({
  records: z.array(aiImportRecordSchema).min(1).max(200)
})

export type AiImportRecordInput = z.infer<typeof aiImportRecordSchema>

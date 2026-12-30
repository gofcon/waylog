import { z } from 'zod'

const folder = z.string().trim().max(300).optional()

/** 개인 저장소 등록 · 수정. 비밀 키는 비우면 이전 값 유지 */
export const userStorageSchema = z.object({
  endpoint: z.string().trim().min(1, '저장소 주소(endpoint)를 입력해 주세요.').max(300),
  bucket: z.string().trim().min(1, '버킷 이름을 입력해 주세요.').max(100).regex(/^[a-z0-9][a-z0-9.-]*$/i, '버킷 이름 형식이 올바르지 않습니다.'),
  region: z.string().trim().max(50).optional(),
  accessKeyId: z.string().trim().min(1, 'Access Key ID 를 입력해 주세요.').max(200),
  secretAccessKey: z.string().trim().max(300).optional(),
  rootFolder: folder,
  trackFolder: folder,
  timelineFolder: folder,
  photosFolder: folder,
  memosFolder: folder,
  draftsFolder: folder
})

/** 명시적 폴더 매핑 저장 (track · timeline · photos · memos · drafts) */
export const userStorageFoldersSchema = z.object({
  trackFolder: z.string().trim().max(2000).optional(),
  timelineFolder: z.string().trim().max(2000).optional(),
  photosFolder: z.string().trim().max(2000).optional(),
  memosFolder: z.string().trim().max(2000).optional(),
  draftsFolder: z.string().trim().max(2000).optional()
})

/** 앱에 보낼 시스템 장소 고르기 */
export const placeSendSelectionSchema = z.object({
  groups: z.array(z.string().trim().min(1).max(64)).max(200),
  ungrouped: z.boolean()
})

export type UserStorageInput = z.output<typeof userStorageSchema>

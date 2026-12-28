import { z } from 'zod'

const folder = z.string().trim().max(300).optional()

/** 연결된 개인 저장소의 읽기/쓰기 Access Key 등록 · 수정 */
export const userStorageKeySchema = z.object({
  accessKeyId: z.string().trim().min(1, 'Access Key ID 를 입력해 주세요.').max(200),
  secretAccessKey: z.string().trim().min(1, 'Secret Access Key 를 입력해 주세요.').max(300)
})

/** 개인 저장소 등록 · 수정. 비밀 키는 비우면 이전 값 유지 */
export const userStorageSchema = z.object({
  provider: z.enum(['gsync', 'gtrace']).optional(),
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

export type UserStorageInput = z.output<typeof userStorageSchema>

/** gsync 연결 코드로 개인 저장소 등록 */
export const gsyncLinkSchema = z.object({
  code: z.string().trim().regex(/^gsc_[\w-]{10,200}$/, '연결 코드는 gsc_ 로 시작합니다.')
})

/** 관리자: gsync 주소 (빈 값 = 지움) */
export const gsyncServerSchema = z.object({
  url: z.string().trim().max(300)
})

/** gsync 가 돌려주는 연결 정보 (POST /api/app-link) */
export const gsyncLinkResponseSchema = z.object({
  id: z.string().min(1),
  storage: z.object({
    endpoint: z.string().min(1),
    bucket: z.string().min(1),
    region: z.string().nullish(),
    basePath: z.string().nullish()
  }),
  folders: z.array(z.object({
    id: z.string().nullish(),
    name: z.string(),
    kind: z.string(),
    category: z.string().nullish(),
    path: z.string().nullish()
  })).nullish(),
  secret: z.string().min(1),
  token: z.string().min(1),
  storageKey: z.object({ accessKeyId: z.string().min(1), secretAccessKey: z.string().min(1) }).nullish()
})

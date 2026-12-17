import { z } from 'zod'

const optionalText = (max: number) => z.string().trim().max(max).optional().default('')

export const registerDeviceSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  /** null 이면 조직 없이 등록, 생략하면 활성 조직 */
  organization_id: z.string().trim().min(1).max(100).nullable().optional(),
  user_id: z.string().trim().min(1).max(100).optional(),
  device_id: optionalText(100),
  owntracks_username: optionalText(100),
  tracker_id: z.string().trim().max(2, 'Tracker ID는 2자 이하입니다.').optional().default(''),
  device_name: optionalText(100),
  color: z.string().trim().regex(/^(#[0-9a-fA-F]{3,8})?$/, '색상은 #RRGGBB 형식이어야 합니다.').optional().default('')
})

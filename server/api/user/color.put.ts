import { z } from 'zod'
import { readBodyWith } from '../../utils/validation'

// 내 개인 색 저장 (사용자마다 하나 — 지도 노드 · 경로 · 사용자 배지)
const colorSchema = z.object({
  color: z.string().trim().regex(/^#[0-9a-f]{6}$/i, 'HEX 색(#RRGGBB)이어야 합니다.')
})

export default defineEventHandler(async (event) => {
  const [{ color }, session, db] = await Promise.all([
    readBodyWith(event, colorSchema),
    requireAuthSession(event),
    getDb()
  ])
  const normalized = color.toLowerCase()
  await db.run('UPDATE user SET color = ? WHERE id = ?', [normalized, session.user.id])
  return { success: true, color: normalized }
})

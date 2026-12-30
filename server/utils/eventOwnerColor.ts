import type { WaylogDb } from './db'

/** 기록마다 주인의 개인 색(owner_color)을 붙임. 동기화 당시 색이 아니라 지금 색이고, 주인이 없으면 기본 색 */
export async function attachOwnerColorToEvents<
  T extends { user_id?: string | null, owner_color?: string | null }
>(db: WaylogDb, rows: T[]): Promise<T[]> {
  const userIds = Array.from(new Set(rows.map(row => row.user_id).filter((id): id is string => Boolean(id))))
  const users = userIds.length
    ? await db.all<{ id: string, color: string | null }>(
        `SELECT id, color FROM user WHERE id IN (${userIds.map(() => '?').join(',')})`,
        userIds
      )
    : []
  const colors = new Map(users.map(u => [u.id, resolvePersonalColor([u.color])]))

  for (const row of rows) {
    row.owner_color = (row.user_id && colors.get(row.user_id)) || DEFAULT_PERSONAL_COLOR
  }
  return rows
}

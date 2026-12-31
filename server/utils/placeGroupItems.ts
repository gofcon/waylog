import type { SqlArg, WaylogDb } from './db'
import { PLACE_SELECT_SQL, touchGroupStatement, visiblePlaceCondition, type PlaceRow } from './placeStore'

const CHUNK = 200

/**
 * 그룹에 장소를 넣고 뺌. 그룹을 고칠 권한은 부르는 쪽에서 먼저 확인할 것
 * - 넣을 때는 볼 수 있는 장소만. 자동으로 찾은 주소는 번호(uid)가 없어 넣지 않음
 */
export async function changeGroupItems(
  db: WaylogDb,
  actor: { userId: string, activeOrgId: string | null },
  groupId: number,
  { addIds = [], removeIds = [] }: { addIds?: number[], removeIds?: number[] }
): Promise<{ added: number, removed: number }> {
  const visible = visiblePlaceCondition({ userId: actor.userId, orgIds: actor.activeOrgId ? [actor.activeOrgId] : [] })
  const statements: { sql: string, args: SqlArg[] }[] = []
  const current = new Set(
    (await db.all<{ location_id: number }>('SELECT location_id FROM place_group_items WHERE group_id = ?', [groupId])).map(r => Number(r.location_id))
  )

  let added = 0
  for (let i = 0; i < addIds.length; i += CHUNK) {
    const chunk = addIds.slice(i, i + CHUNK)
    const rows = await db.all<PlaceRow>(
      `${PLACE_SELECT_SQL} WHERE lc.id IN (${chunk.map(() => '?').join(',')}) AND lc.uid IS NOT NULL AND ${visible.sql}`,
      [...chunk, ...visible.args]
    )
    for (const row of rows) {
      if (current.has(Number(row.id))) continue
      current.add(Number(row.id))
      added++
      statements.push({ sql: 'INSERT OR IGNORE INTO place_group_items (group_id, location_id) VALUES (?, ?)', args: [groupId, row.id] })
    }
  }

  let removed = 0
  if (removeIds.length > 0) {
    // 화면에는 고친 내 장소가 보여도 그룹에는 원본이 들어 있을 수 있음
    const targets = new Set<number>(removeIds)
    for (let i = 0; i < removeIds.length; i += CHUNK) {
      const chunk = removeIds.slice(i, i + CHUNK)
      const bases = await db.all<{ id: number }>(
        `SELECT id FROM location_cache WHERE uid IN (
           SELECT base_uid FROM location_cache WHERE user_id = ? AND base_uid IS NOT NULL AND id IN (${chunk.map(() => '?').join(',')}))`,
        [actor.userId, ...chunk]
      )
      for (const base of bases) targets.add(Number(base.id))
    }
    for (const id of targets) {
      if (!current.has(id)) continue
      removed++
      statements.push({ sql: 'DELETE FROM place_group_items WHERE group_id = ? AND location_id = ?', args: [groupId, id] })
    }
  }

  if (statements.length > 0) {
    statements.push(touchGroupStatement(groupId))
    for (let i = 0; i < statements.length; i += CHUNK) await db.batch(statements.slice(i, i + CHUNK))
  }
  return { added, removed }
}

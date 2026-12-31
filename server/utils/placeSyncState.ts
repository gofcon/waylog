import type { PlaceSyncState } from '#shared/types/domain'
import type { WaylogDb } from './db'
import { getPlaceSyncReport, parsePlaceSendSelection, placesFolderOf } from './placeFileSync'
import { loadVisibleGroups } from './placeStore'
import { getUserStorageRow } from './userStorage'

/** 설정 화면에 보일 장소 맞추기 상태 */
export async function loadPlaceSyncState(db: WaylogDb, { userId, isAdmin }: { userId: string, isAdmin: boolean }): Promise<PlaceSyncState> {
  const [row, groups, counts, report] = await Promise.all([
    getUserStorageRow(db, userId),
    loadVisibleGroups(db, userId),
    db.all<{ group_id: number, count: number }>(
      'SELECT i.group_id, COUNT(*) as count FROM place_group_items i JOIN location_cache lc ON lc.id = i.location_id WHERE lc.deleted_at IS NULL GROUP BY i.group_id'
    ),
    getPlaceSyncReport(db, userId)
  ])
  const countById = new Map(counts.map(c => [Number(c.group_id), Number(c.count)]))
  const systemGroups = groups.filter(g => g.is_system)
  const selection = parsePlaceSendSelection(row?.place_groups_json)
  return {
    isAdmin,
    path: placesFolderOf(row?.root_folder),
    groups: systemGroups.map(g => ({ uid: g.uid, name: g.name, count: countById.get(Number(g.id)) ?? 0 })),
    // 없어진 그룹은 뺌
    selected: selection.groups.filter(uid => systemGroups.some(g => g.uid === uid)),
    ungrouped: selection.ungrouped,
    report
  }
}

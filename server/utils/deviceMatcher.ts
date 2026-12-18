import type { WaylogDb } from './db'
import { DEFAULT_PERSONAL_COLOR, resolvePersonalColor } from '#shared/utils/personalColor'

interface DeviceRow {
  id: string
  user_id: string
  device_id: string
  tracker_id?: string | null
  device_name: string
  color?: string | null
  created_at?: string | null
}

/**
 * timeline_events 행 목록에 일치하는 user_devices(device_name, device_color) 정보를 결합합니다.
 * - Turso(libSQL)는 LEFT JOIN ... ON (SELECT ... WHERE outer.col ...) 상관 서브쿼리를 허용하지 않으므로
 *   단일 SELECT 후 메모리에서 동일 우선순위로 매칭합니다.
 */
export async function attachDeviceMetaToEvents<
  T extends { user_id?: string | null, device_id?: string | null, device_name?: string | null, device_color?: string | null }
>(db: WaylogDb, rows: T[]): Promise<T[]> {
  if (!rows || rows.length === 0) return rows

  const userIds = Array.from(new Set(rows.map(row => row.user_id).filter((id): id is string => Boolean(id))))
  const [devices, users] = await Promise.all([
    db.all<DeviceRow>(
      'SELECT id, user_id, device_id, tracker_id, device_name, color, created_at FROM user_devices ORDER BY created_at DESC'
    ),
    userIds.length
      ? db.all<{ id: string, color: string | null }>(
          `SELECT id, color FROM user WHERE id IN (${userIds.map(() => '?').join(',')})`,
          userIds
        )
      : Promise.resolve([])
  ])

  // 개인 색은 사용자마다 하나: 사용자 색 → (없으면) 그 사람의 최근 기기 색 → 기본 색
  const latestDeviceColor = new Map<string, string>()
  for (const d of devices) {
    if (d.user_id && d.color && !latestDeviceColor.has(d.user_id)) latestDeviceColor.set(d.user_id, d.color)
  }
  const userColor = new Map(users.map(u => [u.id, u.color]))
  const personalColorOf = (userId: string) => resolvePersonalColor(userColor.get(userId), latestDeviceColor.get(userId))

  for (const row of rows) {
    // 기록의 색 = 주인의 개인 색 (동기화 당시 기기 색이 아니라 지금 색). 주인이 없으면 기본 색
    row.device_color = row.user_id ? personalColorOf(row.user_id) : DEFAULT_PERSONAL_COLOR
    const rawDev = typeof row.device_id === 'string' ? row.device_id.trim().toLowerCase() : ''
    if (!rawDev) continue

    let best: DeviceRow | null = null
    let bestScore = Infinity

    for (const d of devices) {
      if (row.user_id && d.user_id !== row.user_id) continue

      const dId = (d.device_id || '').trim().toLowerCase()
      const tId = (d.tracker_id || '').trim().toLowerCase()
      const exactDeviceMatch = dId === rawDev
      const trackerMatch = Boolean(tId && tId === rawDev)
      if (!exactDeviceMatch && !trackerMatch) continue

      const score
        = (row.user_id && d.user_id === row.user_id ? 0 : 10)
          + (exactDeviceMatch ? 0 : 1)

      if (score < bestScore) {
        bestScore = score
        best = d
        if (score === 0) break // 이미 created_at DESC 순이므로 최상위 매칭 즉시 확정
      }
    }

    if (best) row.device_name = best.device_name
  }

  return rows
}

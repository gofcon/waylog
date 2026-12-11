import type { WaylogDb } from './db';

interface DeviceRow {
  id: string;
  user_id: string;
  device_id: string;
  tracker_id?: string | null;
  device_name: string;
  color?: string | null;
  created_at?: string | null;
}

/**
 * timeline_events 행 목록에 일치하는 user_devices(device_name, device_color) 정보를 결합합니다.
 * - Turso(libSQL)는 LEFT JOIN ... ON (SELECT ... WHERE outer.col ...) 상관 서브쿼리를 허용하지 않으므로
 *   단일 SELECT 후 메모리에서 동일 우선순위로 매칭합니다.
 */
export async function attachDeviceMetaToEvents<
  T extends { user_id?: string | null; device_id?: string | null; device_name?: string | null; device_color?: string | null }
>(db: WaylogDb, rows: T[]): Promise<T[]> {
  if (!rows || rows.length === 0) return rows;

  const hasAnyDeviceId = rows.some(r => typeof r.device_id === 'string' && r.device_id.trim() !== '');
  if (!hasAnyDeviceId) return rows;

  const devices = await db.all<DeviceRow>(
    'SELECT id, user_id, device_id, tracker_id, device_name, color, created_at FROM user_devices ORDER BY created_at DESC'
  );
  if (devices.length === 0) return rows;

  for (const row of rows) {
    const rawDev = typeof row.device_id === 'string' ? row.device_id.trim().toLowerCase() : '';
    if (!rawDev) continue;

    let best: DeviceRow | null = null;
    let bestScore = Infinity;

    for (const d of devices) {
      if (row.user_id && d.user_id !== row.user_id) continue;

      const dId = (d.device_id || '').trim().toLowerCase();
      const tId = (d.tracker_id || '').trim().toLowerCase();
      const exactDeviceMatch = dId === rawDev;
      const trackerMatch = Boolean(tId && tId === rawDev);
      if (!exactDeviceMatch && !trackerMatch) continue;

      const score =
        (row.user_id && d.user_id === row.user_id ? 0 : 10) +
        (exactDeviceMatch ? 0 : 1);

      if (score < bestScore) {
        bestScore = score;
        best = d;
        if (score === 0) break; // 이미 created_at DESC 순이므로 최상위 매칭 즉시 확정
      }
    }

    if (best) {
      row.device_name = best.device_name;
      row.device_color = best.color || null;
    }
  }

  return rows;
}

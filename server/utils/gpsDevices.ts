import type { GpsDevice } from '#shared/types/domain'
import type { WaylogQueryRunner } from './db'

/** 내 위치 기록에 나온 휴대폰 목록. 예전에 이름을 등록한 기기는 그 이름으로 */
export async function loadGpsDevices(db: WaylogQueryRunner, userId: string): Promise<GpsDevice[]> {
  const [used, named] = await Promise.all([
    db.all<{ device_id: string }>(
      'SELECT DISTINCT device_id FROM gps_points WHERE user_id = ? AND device_id IS NOT NULL AND device_id != \'\' ORDER BY device_id',
      [userId]
    ),
    db.all<{ device_id: string, device_name: string }>('SELECT device_id, device_name FROM user_devices WHERE user_id = ?', [userId])
  ])
  const names = new Map(named.map(d => [d.device_id.toLowerCase(), d.device_name]))
  return used.map(d => ({ id: d.device_id, name: names.get(d.device_id.toLowerCase()) || d.device_id }))
}

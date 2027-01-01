import type { GDiaryQueryRunner } from './db'

/** 내 위치 기록에 나온 휴대폰 이름 목록 (GPS 파일에 적힌 값) */
export async function loadGpsDevices(db: GDiaryQueryRunner, userId: string): Promise<string[]> {
  const rows = await db.all<{ device_id: string }>(
    'SELECT DISTINCT device_id FROM gps_points WHERE user_id = ? AND device_id IS NOT NULL AND device_id != \'\' ORDER BY device_id',
    [userId]
  )
  return rows.map(row => row.device_id)
}

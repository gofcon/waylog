import { getDb } from '../../utils/db'
import { loadGpsDevices } from '../../utils/gpsDevices'

/** 내 위치 기록에 나온 휴대폰 목록 (내보내기 API 주소를 만들 때 고름) */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  return loadGpsDevices(await getDb(), session.user.id)
})

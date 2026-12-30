import { getDb } from '../../utils/db'
import { syncPlaceFiles } from '../../utils/placeFileSync'

/** 앱(GTrace)과 장소 맞추기: 저장소 places/ 의 앱 파일을 합치고 glog.json 을 씀 */
export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  return syncPlaceFiles(await getDb(), session.user.id)
})

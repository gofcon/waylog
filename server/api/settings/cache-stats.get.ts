import { getDb } from '../../utils/db'
import { PLACE_SELECT_SQL, visiblePlaceCondition, type PlaceRow } from '../../utils/placeStore'
import { resolveLocationActor } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const actor = await resolveLocationActor(event)
  const db = await getDb()
  const visible = visiblePlaceCondition({ userId: actor.userId })

  const [counts, recentPlaces] = await Promise.all([
    db.all<{ source: string, count: number, mine: number }>(
      `SELECT lc.source, COUNT(*) as count, SUM(CASE WHEN lc.user_id = ? THEN 1 ELSE 0 END) as mine
       FROM location_cache lc LEFT JOIN user u ON lc.user_id = u.id
       WHERE ${visible.sql}
       GROUP BY lc.source`,
      [actor.userId, ...visible.args]
    ),
    db.all<PlaceRow>(`${PLACE_SELECT_SQL} WHERE ${visible.sql} ORDER BY lc.updated_at DESC, lc.id DESC LIMIT 10`, visible.args)
  ])
  const countOf = (source: string) => Number(counts.find(c => c.source === source)?.count ?? 0)

  return {
    success: true,
    totalCount: counts.reduce((sum, c) => sum + Number(c.count), 0),
    kakaoCount: countOf('kakao'),
    osmCount: countOf('osm'),
    customCount: countOf('custom'),
    personalCount: actor.isAdmin ? 0 : counts.reduce((sum, c) => sum + Number(c.mine), 0),
    recentPlaces
  }
})

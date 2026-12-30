import { getDb, type SqlArg } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { isSystemLocationCandidate } from '../../utils/locationMatcher'
import { deletePlaceStatements, PLACE_SELECT_SQL, type PlaceRow } from '../../utils/placeStore'
import { writePlaceFileInBackground } from '../../utils/placeFileSync'
import { resolveLocationActor } from '../../utils/security'
import { readBodyWith } from '../../utils/validation'
import { deletePlacesSchema } from '#shared/schemas/settings'

const CHUNK = 200

/**
 * 장소 삭제: 일반 계정은 내 장소만, 관리자는 시스템 공용 장소만
 * - 삭제 표시만 해 앱에도 전함. 자동으로 찾은 주소는 행을 지움
 * - 이름을 고친 내 장소를 지우면 그 방문은 원본 이름으로 돌아감
 */
export default defineEventHandler(async (event) => {
  const body = await readBodyWith(event, deletePlacesSchema)
  const ids: SqlArg[] = body.ids ?? (body.id ? [body.id] : [])
  const coordKeys: SqlArg[] = ids.length > 0 ? [] : (body.coord_keys ?? (body.coord_key ? [body.coord_key] : []))
  const values = ids.length > 0 ? ids : coordKeys

  if (values.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '삭제할 id(또는 coord_key) 목록이 필요합니다.'
    })
  }

  const actor = await resolveLocationActor(event)
  const db = await getDb()
  try {
    const targets: PlaceRow[] = []
    for (let i = 0; i < values.length; i += CHUNK) {
      const chunk = values.slice(i, i + CHUNK)
      const rows = await db.all<PlaceRow>(
        `${PLACE_SELECT_SQL} WHERE lc.deleted_at IS NULL AND ${ids.length > 0 ? 'lc.id' : 'lc.coord_key'} IN (${chunk.map(() => '?').join(',')})`,
        chunk
      )
      targets.push(...rows.filter(row => (actor.isAdmin ? isSystemLocationCandidate(row) : row.user_id === actor.userId)))
    }

    if (targets.length === 0 && !actor.isAdmin) {
      throw createError({
        statusCode: 403,
        statusMessage: '시스템 공용 위치는 관리자만 삭제할 수 있습니다. 내가 등록한 장소만 삭제할 수 있습니다.'
      })
    }

    const statements = await deletePlaceStatements(db, targets)
    for (let i = 0; i < statements.length; i += CHUNK) await db.batch(statements.slice(i, i + CHUNK))
    clearMemoryCache()
    await writePlaceFileInBackground(db, actor)

    return {
      success: true,
      deletedCount: targets.length,
      message: `${targets.length}개의 저장된 위치 항목이 삭제되었습니다.`
    }
  } catch (err: unknown) {
    if ((err as { statusCode?: number })?.statusCode) throw err
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 삭제 실패: ${getErrorMessage(err)}`
    })
  }
})

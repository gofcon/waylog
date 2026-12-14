import { getDb } from '../../utils/db'
import { clearMemoryCache } from '../../utils/geocoding'
import { resolveLocationActor } from '../../utils/security'

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {}
  let ids: number[] = []
  let coordKeys: string[] = []

  if (Array.isArray(body.ids)) {
    ids = body.ids.map((v: unknown) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0)
  } else if (body.id !== undefined && body.id !== null && body.id !== '') {
    const n = Number(body.id)
    if (Number.isInteger(n) && n > 0) ids = [n]
  }

  if (ids.length === 0) {
    if (Array.isArray(body.coord_keys)) {
      coordKeys = body.coord_keys.filter((k: unknown): k is string => typeof k === 'string' && k.trim() !== '')
    } else if (typeof body.coord_key === 'string' && body.coord_key.trim()) {
      coordKeys = [body.coord_key.trim()]
    }
  }

  if (ids.length === 0 && coordKeys.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '삭제할 id(또는 coord_key) 목록이 필요합니다.'
    })
  }

  const actor = await resolveLocationActor(event)
  const db = await getDb()
  try {
    let deletedCount = 0

    // 권한 범위 조건 (user.admin_yn 기준):
    // - 관리자(admin_yn = 'Y'): 시스템 공용(관리자 소유 또는 'system') 행 삭제 가능 (일반 사용자 개인 커스텀 보호)
    // - 일반 사용자(admin_yn = 'N'): 본인(user_id = actor.userId)이 등록한 개인 커스텀 행만 삭제 가능
    const scopeSql = actor.isAdmin
      ? '(user_id IN (SELECT id FROM user WHERE UPPER(COALESCE(admin_yn, \'N\')) = \'Y\') OR user_id = \'system\' OR user_id IS NULL OR TRIM(user_id) = \'\')'
      : 'user_id = ?'
    const scopeParams: SqlArg[] = actor.isAdmin ? [] : [actor.userId]

    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(',')
      const res = await db.run(
        `DELETE FROM location_cache WHERE id IN (${placeholders}) AND ${scopeSql}`,
        [...ids, ...scopeParams]
      )
      deletedCount = res.changes
    } else {
      const placeholders = coordKeys.map(() => '?').join(',')
      const res = await db.run(
        `DELETE FROM location_cache WHERE coord_key IN (${placeholders}) AND ${scopeSql}`,
        [...coordKeys, ...scopeParams]
      )
      deletedCount = res.changes
    }

    if (deletedCount === 0 && !actor.isAdmin) {
      throw createError({
        statusCode: 403,
        statusMessage: '시스템 공용 위치는 관리자만 삭제할 수 있습니다. 본인이 등록한 개인 커스텀 위치만 삭제할 수 있습니다.'
      })
    }

    clearMemoryCache()

    return {
      success: true,
      deletedCount,
      message: `${deletedCount}개의 저장된 위치 항목이 삭제되었습니다.`
    }
  } catch (err: unknown) {
    if ((err as { statusCode?: number })?.statusCode) throw err
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 삭제 실패: ${getErrorMessage(err)}`
    })
  }
})

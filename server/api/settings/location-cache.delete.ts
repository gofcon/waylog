import { getDb } from '../../utils/db';
import { clearMemoryCache } from '../../utils/geocoding';
import { resolveLocationActor } from '../../utils/security';

export default defineEventHandler(async (event) => {
  const body = (await readBody(event).catch(() => ({}))) || {};
  let ids: number[] = [];
  let coordKeys: string[] = [];

  if (Array.isArray(body.ids)) {
    ids = body.ids.map((v: any) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0);
  } else if (body.id !== undefined && body.id !== null && body.id !== '') {
    const n = Number(body.id);
    if (Number.isInteger(n) && n > 0) ids = [n];
  }

  if (ids.length === 0) {
    if (Array.isArray(body.coord_keys)) {
      coordKeys = body.coord_keys.filter((k: any) => typeof k === 'string' && k.trim() !== '');
    } else if (typeof body.coord_key === 'string' && body.coord_key.trim()) {
      coordKeys = [body.coord_key.trim()];
    }
  }

  if (ids.length === 0 && coordKeys.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '삭제할 id(또는 coord_key) 목록이 필요합니다.'
    });
  }

  const actor = await resolveLocationActor(event);
  const db = await getDb();
  try {
    let deletedCount = 0;

    // 권한 범위 조건:
    // - 로그인 일반 사용자: 본인 개인 커스텀(user_id = actor.userId)만 삭제 가능
    // - 로그인 관리자: 시스템 공용(user_id IS NULL) + 본인 개인 커스텀 삭제 가능 (타인 개인 커스텀 보호)
    // - 미인증 로컬 단독 모드: 시스템 공용(user_id IS NULL) 삭제 가능
    let scopeSql = 'user_id IS NULL';
    const scopeParams: any[] = [];
    if (actor.userId) {
      if (actor.isAdmin) {
        scopeSql = '(user_id IS NULL OR user_id = ?)';
        scopeParams.push(actor.userId);
      } else {
        scopeSql = 'user_id = ?';
        scopeParams.push(actor.userId);
      }
    }

    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(',');
      const res = await db.run(
        `DELETE FROM location_cache WHERE id IN (${placeholders}) AND ${scopeSql}`,
        [...ids, ...scopeParams]
      );
      deletedCount = res.changes;
    } else {
      const placeholders = coordKeys.map(() => '?').join(',');
      const res = await db.run(
        `DELETE FROM location_cache WHERE coord_key IN (${placeholders}) AND ${scopeSql}`,
        [...coordKeys, ...scopeParams]
      );
      deletedCount = res.changes;
    }

    if (deletedCount === 0 && actor.userId && !actor.isAdmin) {
      throw createError({
        statusCode: 403,
        statusMessage: '시스템 공용 위치는 관리자만 삭제할 수 있습니다. 본인이 등록한 개인 커스텀 위치만 삭제할 수 있습니다.'
      });
    }

    clearMemoryCache();

    return {
      success: true,
      deletedCount,
      message: `${deletedCount}개의 저장된 위치 항목이 삭제되었습니다.`
    };
  } catch (err: any) {
    if (err?.statusCode) throw err;
    throw createError({
      statusCode: 500,
      statusMessage: `저장된 위치 삭제 실패: ${err.message}`
    });
  }
});

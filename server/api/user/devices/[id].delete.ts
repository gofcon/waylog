import { getDb } from '../../../utils/db';
import { auth } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') || (getQuery(event).id as string);
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '기기 식별자(ID)가 필요합니다.' });
  }

  const db = getDb();

  // 기기 정보 확인
  const device = db.prepare('SELECT * FROM user_devices WHERE id = ?').get(id) as any;
  if (!device) {
    throw createError({ statusCode: 404, statusMessage: '해당 기기를 찾을 수 없습니다.' });
  }

  // 기기 연동 해제 (삭제)
  const res = db.prepare('DELETE FROM user_devices WHERE id = ?').run(id);

  return {
    success: res.changes > 0,
    message: res.changes > 0 ? '기기 연동이 성공적으로 해제되었습니다.' : '기기를 찾을 수 없습니다.'
  };
});

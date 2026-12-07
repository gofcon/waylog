import { getDb } from '../../utils/db';
import { deletePhotoFileQuietly } from '../../utils/photoStorage';

export default defineEventHandler((event) => {
  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '사진 ID가 필요합니다.' });
  }

  const db = getDb();
  const row = db
    .prepare("SELECT id, file_path, COALESCE(storage_type, 'local_upload') as storage_type FROM event_photos WHERE id = ?")
    .get(id) as { id: string; file_path: string; storage_type: string } | undefined;

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: '삭제할 사진을 찾을 수 없습니다.' });
  }

  db.prepare('DELETE FROM event_photos WHERE id = ?').run(id);

  // 외부 폴더 참조 사진은 원본 파일을 건드리지 않고 DB 연결만 해제
  if (row.storage_type !== 'external_ref' && row.file_path) {
    deletePhotoFileQuietly(row.file_path);
  }

  return {
    success: true,
    storageType: row.storage_type,
    message:
      row.storage_type === 'external_ref'
        ? '외부 폴더 사진 연결이 해제되었습니다. (원본 파일은 그대로 유지됩니다)'
        : '사진이 삭제되었습니다.'
  };
});

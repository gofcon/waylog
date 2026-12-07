import fs from 'node:fs';
import { getDb, isVercelEnvironment } from '../../utils/db';
import { isPathInsideRoots } from '../../utils/photoFolderScanner';
import { getConfiguredPhotoLibraryRoots, resolvePhotoAbsolutePath } from '../../utils/photoStorage';
import { getS3Config, getS3ObjectReadUrl } from '../../utils/s3Client';

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id');
  if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
    throw createError({ statusCode: 400, statusMessage: '유효하지 않은 사진 ID입니다.' });
  }

  const db = await getDb();
  const row = await db.get<{
    file_path: string;
    mime_type: string;
    original_name: string;
    storage_type: string;
    external_path?: string | null;
  }>(
    `
    SELECT file_path, mime_type, original_name,
           COALESCE(storage_type, 'local_upload') as storage_type, external_path
    FROM event_photos
    WHERE id = ?
  `,
    [id]
  );

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: '사진을 찾을 수 없습니다.' });
  }

  if (row.storage_type === 's3') {
    const s3 = getS3Config();
    if (!s3 || !row.file_path) {
      throw createError({ statusCode: 503, statusMessage: 'S3/R2 스토리지 환경변수가 설정되지 않았습니다.' });
    }
    const signedUrl = getS3ObjectReadUrl(s3, row.file_path, 3600);
    return sendRedirect(event, signedUrl, 302);
  }

  if (isVercelEnvironment()) {
    throw createError({
      statusCode: 404,
      statusMessage: '로컬 디스크에 저장된 사진은 클라우드 환경에서 직접 읽을 수 없습니다.'
    });
  }

  let absPath: string | null = null;
  if (row.storage_type === 'external_ref') {
    const allowedRoots = await getConfiguredPhotoLibraryRoots(db);
    if (!row.external_path || !isPathInsideRoots(row.external_path, allowedRoots)) {
      throw createError({
        statusCode: 403,
        statusMessage: '허용된 사진 폴더 경로에 속하지 않는 파일입니다. 환경 설정에서 사진 폴더 경로를 확인해주세요.'
      });
    }
    absPath = row.external_path;
  } else {
    absPath = resolvePhotoAbsolutePath(row.file_path);
  }

  if (!absPath || !fs.existsSync(absPath)) {
    throw createError({ statusCode: 404, statusMessage: '사진 파일이 디스크에 존재하지 않습니다.' });
  }

  setResponseHeader(event, 'Content-Type', row.mime_type || 'application/octet-stream');
  setResponseHeader(event, 'Cache-Control', 'private, max-age=86400');
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff');

  return fs.readFileSync(absPath);
});

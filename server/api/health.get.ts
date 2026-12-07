import { getDb, isVercelEnvironment } from '../utils/db';
import { isS3Configured } from '../utils/s3Client';

export default defineEventHandler(async () => {
  const db = await getDb();
  return {
    status: 'ok',
    app: 'waylog',
    runtime: isVercelEnvironment() ? 'vercel' : 'node',
    dbProvider: db.provider,
    dbTarget: db.dbTargetLabel,
    s3Configured: isS3Configured(),
    timestamp: new Date().toISOString()
  };
});

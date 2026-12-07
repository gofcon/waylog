import { auth } from '../../utils/auth';
import { getDb } from '../../utils/db';

export default defineEventHandler(async (event) => {
  await getDb();
  return auth.handler(toWebRequest(event));
});

export default defineEventHandler(async (event) => {
  const date = getRouterParam(event, 'date');
  if (!date) {
    throw createError({ statusCode: 400, statusMessage: 'Date is required' });
  }

  const body = await readBody(event);
  const db = getDb();

  const title = body.title ?? '';
  const content = body.content ?? '';
  const weather = body.weather ?? 'sunny';
  const mood = body.mood ?? 'good';
  const tags = body.tags ?? '';

  const upsert = db.prepare(`
    INSERT INTO journals (date, title, content, weather, mood, tags, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(date) DO UPDATE SET
      title = excluded.title,
      content = excluded.content,
      weather = excluded.weather,
      mood = excluded.mood,
      tags = excluded.tags,
      updated_at = CURRENT_TIMESTAMP
  `);

  upsert.run(date, title, content, weather, mood, tags);

  return { success: true, date };
});

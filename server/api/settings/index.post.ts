export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const db = getDb();

  const upsert = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  const runTx = db.transaction((entries: [string, any][]) => {
    for (const [k, v] of entries) {
      upsert.run(k, String(v));
    }
  });

  runTx(Object.entries(body));

  return { success: true };
});

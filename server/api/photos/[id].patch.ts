import { getDb } from '../../utils/db';

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id');
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: '사진 ID가 필요합니다.' });
  }

  const body = (await readBody(event).catch(() => ({}))) || {};
  const db = getDb();

  const existing = db.prepare('SELECT * FROM event_photos WHERE id = ?').get(id) as any;
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: '사진을 찾을 수 없습니다.' });
  }

  const nextCaption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 300) : existing.caption;
  let nextEventId = existing.event_id;
  let nextDate = existing.journal_date;

  if (typeof body.eventId === 'string' && body.eventId.trim() && body.eventId.trim() !== existing.event_id) {
    const targetEv = db
      .prepare('SELECT id, journal_date FROM timeline_events WHERE id = ?')
      .get(body.eventId.trim()) as { id: string; journal_date: string } | undefined;
    if (!targetEv) {
      throw createError({ statusCode: 404, statusMessage: '이동할 타임라인 이벤트를 찾을 수 없습니다.' });
    }
    nextEventId = targetEv.id;
    nextDate = targetEv.journal_date;
  }

  db.prepare(`
    UPDATE event_photos
    SET caption = ?, event_id = ?, journal_date = ?
    WHERE id = ?
  `).run(nextCaption, nextEventId, nextDate, id);

  return {
    success: true,
    id,
    event_id: nextEventId,
    journal_date: nextDate,
    caption: nextCaption,
    message: '사진 정보가 수정되었습니다.'
  };
});

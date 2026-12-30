import { randomUUID } from 'node:crypto'
import { createEventSchema } from '#shared/schemas/events'
import { normalizeKstTimestamp, toKstIso } from '#shared/utils/date'
import { readBodyWith } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const body = await readBodyWith(event, createEventSchema)
  const [db, session] = await Promise.all([getDb(), requireAuthSession(event)])

  const id = body.id || randomUUID()
  const journalDate = body.journal_date
  const timestamp = normalizeKstTimestamp(body.timestamp) || toKstIso(Date.now())
  const metadataJson = body.metadata ? JSON.stringify(body.metadata) : (body.metadata_json || '{}')

  await db.run(
    `
    INSERT INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    [id, journalDate, timestamp, body.source, body.category, body.title, body.description, Math.round(body.amount ?? 0), body.lat ?? null, body.lng ?? null, metadataJson, session.user.id]
  )

  return { success: true, id }
})

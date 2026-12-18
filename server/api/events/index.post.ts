import { randomUUID } from 'node:crypto'
import { createEventSchema } from '#shared/schemas/events'
import { readBodyWith } from '../../utils/validation'
import { tryAutoLinkNodes } from '../../utils/nodeLinks'

export default defineEventHandler(async (event) => {
  const body = await readBodyWith(event, createEventSchema)
  const [db, session] = await Promise.all([getDb(), requireAuthSession(event)])

  const id = body.id || randomUUID()
  const journalDate = body.journal_date
  const timestamp = body.timestamp || new Date().toISOString()
  const metadataJson = body.metadata ? JSON.stringify(body.metadata) : (body.metadata_json || '{}')

  // 일기 레코드가 없으면 빈 일기 생성
  await db.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)', [journalDate, '', ''])

  await db.run(
    `
    INSERT INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    [id, journalDate, timestamp, body.source, body.category, body.title, body.description, body.amount ?? null, body.lat ?? null, body.lng ?? null, metadataJson, session.user.id]
  )

  await tryAutoLinkNodes(db, [journalDate], 'manual')
  return { success: true, id }
})

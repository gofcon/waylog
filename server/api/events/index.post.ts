import { randomUUID } from 'node:crypto'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const [db, session] = await Promise.all([getDb(), requireAuthSession(event)])

  const id = body.id || randomUUID()
  const journalDate = body.journal_date
  const timestamp = body.timestamp || new Date().toISOString()
  const source = body.source || 'manual'
  const category = body.category || 'custom'
  const title = body.title
  const description = body.description || ''
  const amount = body.amount !== undefined && body.amount !== null && body.amount !== '' ? Number(body.amount) : null
  const lat = body.lat !== undefined && body.lat !== null && body.lat !== '' ? Number(body.lat) : null
  const lng = body.lng !== undefined && body.lng !== null && body.lng !== '' ? Number(body.lng) : null
  const metadataJson = typeof body.metadata === 'object' ? JSON.stringify(body.metadata) : (body.metadata_json || '{}')

  if (!journalDate || !title) {
    throw createError({ statusCode: 400, statusMessage: 'journal_date and title are required' })
  }

  // 일기 레코드가 없으면 빈 일기 생성
  await db.run('INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)', [journalDate, '', ''])

  await db.run(
    `
    INSERT INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    [id, journalDate, timestamp, source, category, title, description, amount, lat, lng, metadataJson, session.user.id]
  )

  return { success: true, id }
})

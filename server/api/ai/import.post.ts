import { createHash } from 'node:crypto'
import { aiImportSchema } from '#shared/schemas/aiImport'
import { readBodyWith } from '../../utils/validation'

// AI 대화 내보내기(Claude · ChatGPT) 가져오기
// - 브라우저가 zip 을 풀고 대화 × 날짜 단위 기록으로 바꿔 묶음으로 보냄 (Vercel 요청 크기 제한)
// - 같은 대화 · 같은 날짜는 같은 id → 다시 가져오면 제목 · 본문만 갱신 (표시명 · 반영 상태 · 숨김은 그대로)
// - 다른 사용자의 기록과 id 가 겹치면 건드리지 않음 (id 에 사용자 id 를 섞음)

export default defineEventHandler(async (event) => {
  const [{ records }, session, db] = await Promise.all([
    readBodyWith(event, aiImportSchema),
    requireAuthSession(event),
    getDb()
  ])
  const userId = session.user.id

  const idOf = (key: string) => createHash('md5').update(`ai-export:${userId}:${key}`).digest('hex')
  const rows = records.map(record => ({ ...record, id: idOf(record.key) }))

  // 새로 추가 / 갱신 개수 (결과 안내용)
  const ids = rows.map(row => row.id)
  const existing = await db.all<{ id: string }>(
    `SELECT id FROM timeline_events WHERE id IN (${ids.map(() => '?').join(',')})`,
    ids
  )
  const existingIds = new Set(existing.map(row => row.id))

  const dates = Array.from(new Set(rows.map(row => row.date)))
  await db.batch([
    ...dates.map(date => ({
      sql: 'INSERT OR IGNORE INTO journals (date, title, content) VALUES (?, ?, ?)',
      args: [date, '', '']
    })),
    ...rows.map(row => ({
      sql: `
        INSERT INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json, user_id)
        VALUES (?, ?, ?, 'ai', ?, ?, ?, null, null, null, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          timestamp = excluded.timestamp,
          title = excluded.title,
          description = excluded.description,
          metadata_json = excluded.metadata_json
        WHERE timeline_events.user_id = excluded.user_id
      `,
      args: [
        row.id,
        row.date,
        row.timestamp,
        `ai-${row.service}`,
        row.title,
        row.description,
        JSON.stringify({
          via: 'export',
          ai: row.service,
          conversationId: row.conversationId,
          url: row.url,
          questionCount: row.questionCount,
          answerCount: row.answerCount
        }),
        userId
      ]
    }))
  ])

  const updated = rows.filter(row => existingIds.has(row.id)).length
  return { success: true, inserted: rows.length - updated, updated, dates: dates.length }
})

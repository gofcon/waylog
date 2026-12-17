import type { Journal, TimelineEvent } from '#shared/types/domain'
import { buildZipBuffer } from '../../utils/zipBuilder'
import { getTodayKst } from '#shared/utils/date'
import { resolveDataScope } from '../../utils/dataScope'
import { eventScopeCondition } from '../../utils/dataScopeRules'
import { listJournals, resolveJournalOwner } from '../../utils/journalStore'

function escapeYamlString(val: unknown): string {
  return String(val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, ' ')
}

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const format = String(query.format || 'json').toLowerCase()
  const [db, scope] = await Promise.all([getDb(), resolveDataScope(event)])

  // 내보내기는 본인 일기 + 본인 기록만 (조직 공유 기록·다른 사용자 일기 제외)
  const owner = await resolveJournalOwner(db, scope.userId)
  const ownScope = eventScopeCondition('e', { ...scope, orgId: null, isAdmin: owner.ownsLegacy })
  const journals: Journal[] = await listJournals(db, owner)
  const allEvents = await db.all<TimelineEvent>(
    `
    SELECT e.* FROM timeline_events e
    WHERE (e.is_hidden IS NULL OR e.is_hidden = 0)
      AND ${ownScope.sql}
    ORDER BY e.timestamp ASC
  `,
    ownScope.args
  )

  // 날짜별 이벤트 그룹핑
  const eventsByDate = new Map<string, TimelineEvent[]>()
  for (const ev of allEvents) {
    if (!ev.journal_date) continue
    if (!eventsByDate.has(ev.journal_date)) {
      eventsByDate.set(ev.journal_date, [])
    }
    eventsByDate.get(ev.journal_date)!.push(ev)
  }

  const exportFiles: { filename: string, content: string }[] = []

  for (const j of journals) {
    const events = eventsByDate.get(j.date) || []
    const totalExpense = events.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)

    // Frontmatter 생성
    let md = `---\n`
    md += `date: "${escapeYamlString(j.date)}"\n`
    md += `title: "${escapeYamlString(j.title || '')}"\n`
    md += `weather: "${escapeYamlString(j.weather || 'sunny')}"\n`
    md += `mood: "${escapeYamlString(j.mood || 'good')}"\n`
    if (typeof j.tags === 'string' && j.tags.trim()) {
      const tagsList = j.tags
        .split(',')
        .map((t: string) => t.trim())
        .filter(Boolean)
        .map((t: string) => `"${escapeYamlString(t)}"`)
        .join(', ')
      if (tagsList) {
        md += `tags: [${tagsList}]\n`
      }
    }
    md += `total_expense: ${totalExpense}\n`
    md += `timeline:\n`
    for (const ev of events) {
      const ts = String(ev.timestamp || '')
      const timeOnly = ts.includes('T') ? ts.split('T')[1].substring(0, 5) : ts
      const displayTitle = ev.custom_title || ev.title || ''
      md += `  - time: "${escapeYamlString(timeOnly)}"\n`
      md += `    source: "${escapeYamlString(ev.source || '')}"\n`
      md += `    category: "${escapeYamlString(ev.category || '')}"\n`
      md += `    title: "${escapeYamlString(displayTitle)}"\n`
      if (ev.amount) {
        md += `    amount: ${ev.amount}\n`
      }
      if (ev.lat != null && ev.lng != null) {
        md += `    location: { lat: ${ev.lat}, lng: ${ev.lng} }\n`
      }
    }
    md += `---\n\n`

    // 본문 추가
    md += String(j.content || '').trim() + '\n'

    exportFiles.push({
      filename: `${j.date}.md`,
      content: md
    })
  }

  if (format === 'zip') {
    if (exportFiles.length === 0) {
      throw createError({ statusCode: 404, statusMessage: '내보낼 일기가 없습니다.' })
    }
    const zipBuf = buildZipBuffer(exportFiles)
    const today = getTodayKst()
    setHeader(event, 'Content-Type', 'application/zip')
    setHeader(event, 'Content-Disposition', `attachment; filename="glog-journals-${today}.zip"`)
    setHeader(event, 'X-Export-Count', String(exportFiles.length))
    return zipBuf
  }

  return {
    count: exportFiles.length,
    files: exportFiles
  }
})

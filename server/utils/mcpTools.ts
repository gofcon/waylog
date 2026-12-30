import { z } from 'zod'
import { getTodayKst, isValidDateStr } from '#shared/utils/date'
import { resolveExportRange } from '#shared/utils/exportData'
import { McpToolError, toolText, type McpServerDef, type McpToolInfo, type McpToolResult } from '#shared/utils/mcpProtocol'
import type { StorageFolderKind } from '#shared/utils/storageFolders'
import type { WaylogDb, SqlArg } from './db'
import { eventScopeCondition, type DataScope } from './dataScopeRules'
import { queryUserLocations } from './exportLocations'
import { listJournals } from './journalStore'
import { getS3ObjectRangeWithMeta, listS3Objects } from './s3Client'
import { getUserStorage, getUserStorageRow, type UserStorage } from './userStorage'

/**
 * GLog MCP 도구 (AI 가 API 키 주인의 데이터를 읽기만 함)
 * - 범위: 키 주인 본인 기록·본인 기기 기록만 (조직 구성원 기록은 넣지 않음)
 * - 쓰기 · 삭제 도구는 없음
 */

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_EVENT_DAYS = 31
const MAX_TEXT_BYTES = 200 * 1024
const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024
const MAX_FIELD_CHARS = 1000

const TEXT_EXTENSIONS = new Set(['json', 'jsonl', 'ndjson', 'txt', 'md', 'csv', 'tsv', 'gpx', 'kml', 'xml', 'html', 'htm', 'log', 'yaml', 'yml', 'geojson'])
const IMAGE_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }
const FOLDER_KINDS = ['photos', 'memos', 'timeline', 'track'] as const satisfies readonly StorageFolderKind[]

export interface McpContext {
  db: WaylogDb
  userId: string
}

const dateStr = z.string().refine(isValidDateStr, 'YYYY-MM-DD')

const clip = (value: unknown, max = MAX_FIELD_CHARS) => {
  const text = typeof value === 'string' ? value : ''
  return text.length > max ? `${text.slice(0, max)}…` : text
}

const extOf = (key: string) => (key.split('/').pop() || '').split('.').pop()?.toLowerCase() || ''

/** 사용자 날짜 조건 → [from, to] (둘 다 포함) */
function resolveDateRange(from?: string, to?: string, fallbackToday = true): { from: string, to: string } | null {
  if (!from && !to) {
    if (!fallbackToday) return null
    const today = getTodayKst()
    return { from: today, to: today }
  }
  const start = from || to!
  const end = to || from!
  if (start > end) throw new McpToolError('from 은 to 보다 앞이거나 같아야 합니다.')
  if ((Date.parse(end) - Date.parse(start)) / DAY_MS >= MAX_EVENT_DAYS) {
    throw new McpToolError(`한 번에 최대 ${MAX_EVENT_DAYS}일까지 조회합니다. 기간을 나눠서 불러 주세요.`)
  }
  return { from: start, to: end }
}

async function ownScope(ctx: McpContext): Promise<DataScope> {
  const row = await ctx.db.get<{ admin_yn: string | null }>('SELECT admin_yn FROM user WHERE id = ?', [ctx.userId])
  // 관리자는 단일 사용자 시절의 소유자 미지정 기록도 본인 기록으로 봄 (화면과 같은 규칙)
  return { userId: ctx.userId, orgId: null, isAdmin: row?.admin_yn === 'Y', isOrgManager: false, canManageLegacy: false }
}

async function requireStorage(ctx: McpContext): Promise<UserStorage> {
  const storage = await getUserStorage(ctx.db, ctx.userId)
  if (!storage) throw new McpToolError('개인 저장소가 연결되어 있지 않습니다. GLog 설정 > 개인 저장소에서 먼저 연결해 주세요.')
  return storage
}

/** 저장소 루트 기준 상대 경로 → 버킷 키 (루트 밖으로 나가는 경로는 거부) */
function toStorageKey(storage: UserStorage, path: string): string {
  const clean = path.trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (!clean || clean.split('/').some(part => part === '..' || part === '.')) throw new McpToolError('파일 경로가 올바르지 않습니다.')
  return clean.startsWith(storage.rootFolder) ? clean : `${storage.rootFolder}${clean}`
}

const relativeKey = (storage: UserStorage, key: string) => (storage.rootFolder && key.startsWith(storage.rootFolder) ? key.slice(storage.rootFolder.length) : key)

async function readImage(storage: UserStorage, key: string, mimeType: string, label: string): Promise<McpToolResult> {
  const { buffer, totalSize } = await getS3ObjectRangeWithMeta(storage.s3, key, MAX_IMAGE_BYTES + 1)
  if (totalSize > MAX_IMAGE_BYTES) {
    throw new McpToolError(`${label} 이미지가 커서(${Math.round(totalSize / 1024 / 1024 * 10) / 10}MB) 보낼 수 없습니다. 최대 ${MAX_IMAGE_BYTES / 1024 / 1024}MB.`)
  }
  return {
    content: [
      { type: 'image', data: buffer.toString('base64'), mimeType },
      { type: 'text', text: label }
    ]
  }
}

// ── 도구 정의 ─────────────────────────────────────────────

interface ToolDef<S extends z.ZodType> {
  name: string
  title: string
  description: string
  schema: S
  run: (ctx: McpContext, args: z.output<S>) => Promise<McpToolResult>
}

const defineTool = <S extends z.ZodType>(def: ToolDef<S>) => def

const toIso = (ms?: number | null) => (ms ? new Date(ms).toISOString() : null)

const overviewTool = defineTool({
  name: 'glog_overview',
  title: 'GLog overview',
  description: 'Start here. Returns today\'s date (KST), the date range and counts of records by source, the diary count, location point count, devices, and whether a personal storage bucket is connected with its folders.',
  schema: z.object({}),
  async run(ctx) {
    const scope = await ownScope(ctx)
    const cond = eventScopeCondition('e', scope)
    const [user, sources, points, devices, storageRow, journals] = await Promise.all([
      ctx.db.get<{ name: string | null }>('SELECT name FROM user WHERE id = ?', [ctx.userId]),
      ctx.db.all<{ source: string, cnt: number, first: string, last: string }>(
        `SELECT e.source AS source, COUNT(*) AS cnt, MIN(e.journal_date) AS first, MAX(e.journal_date) AS last
         FROM timeline_events e WHERE ${cond.sql} AND (e.is_hidden IS NULL OR e.is_hidden = 0)
         GROUP BY e.source ORDER BY cnt DESC`,
        cond.args
      ),
      ctx.db.get<{ cnt: number, first: number | null, last: number | null }>(
        'SELECT COUNT(*) AS cnt, MIN(timestamp) AS first, MAX(timestamp) AS last FROM gps_points WHERE user_id = ?',
        [ctx.userId]
      ),
      ctx.db.all<{ device_name: string | null, device_id: string | null }>(
        'SELECT device_name, device_id FROM user_devices WHERE user_id = ? ORDER BY created_at',
        [ctx.userId]
      ),
      getUserStorageRow(ctx.db, ctx.userId),
      listJournals(ctx.db, ctx.userId)
    ])
    const storage = storageRow ? await getUserStorage(ctx.db, ctx.userId) : null
    return toolText({
      user: user?.name || '',
      today: getTodayKst(),
      timezone: 'Asia/Seoul (dates are KST calendar days)',
      records: sources.map(s => ({ source: s.source, count: Number(s.cnt), firstDate: s.first, lastDate: s.last })),
      sourceGuide: {
        gps_tracker: 'visits/moves built from phone GPS',
        google: 'Google Timeline visits and moves',
        sms: 'text messages (from the phone app)',
        notification: 'app notifications (from the phone app)',
        memo: 'memos',
        share: 'things shared to the phone app',
        card: 'card payment entered by hand',
        manual: 'manually written records',
        whatsapp: 'messages', telegram: 'messages',
        chrome: 'web browsing history',
        ai: 'saved AI conversations'
      },
      expenseGuide: 'A record is an expense when it has an amount (KRW, negative = cancelled), whatever its source',
      diaries: { count: journals.length, firstDate: journals.at(-1)?.date || null, lastDate: journals[0]?.date || null },
      locationPoints: { count: Number(points?.cnt || 0), first: toIso(points?.first), last: toIso(points?.last) },
      devices: devices.map(d => d.device_name || d.device_id || ''),
      storage: storage
        ? {
            connected: true,
            rootFolder: storage.rootFolder,
            folders: Object.fromEntries(FOLDER_KINDS.map(kind => [kind, storage.folderLists[kind].map(f => relativeKey(storage, f))]))
          }
        : { connected: false }
    })
  }
})

const listEventsTool = defineTool({
  name: 'glog_list_events',
  title: 'List records',
  description: 'Lists records (visits, moves, memos, expenses, messages, web history, AI chats) in time order. Give a date range (KST, at most 31 days; default today), and optionally sources and a text query. With only a query and no dates, searches all dates (newest first). Each item has photo ids you can open with glog_get_photo.',
  schema: z.object({
    from: dateStr.optional().describe('First day, YYYY-MM-DD (KST)'),
    to: dateStr.optional().describe('Last day, YYYY-MM-DD (KST), inclusive'),
    sources: z.array(z.string().min(1).max(40)).max(20).optional().describe('e.g. ["gps_tracker","google"] for visits, ["memo"], ["sms"]'),
    query: z.string().trim().min(1).max(100).optional().describe('Text to find in the title or description'),
    limit: z.number().int().min(1).max(500).default(200)
  }),
  async run(ctx, args) {
    const range = resolveDateRange(args.from, args.to, !args.query)
    const scope = await ownScope(ctx)
    const cond = eventScopeCondition('e', scope)
    const where = [cond.sql, '(e.is_hidden IS NULL OR e.is_hidden = 0)']
    const params: SqlArg[] = [...cond.args]
    if (range) {
      where.push('e.journal_date >= ?', 'e.journal_date <= ?')
      params.push(range.from, range.to)
    }
    if (args.sources?.length) {
      where.push(`e.source IN (${args.sources.map(() => '?').join(', ')})`)
      params.push(...args.sources)
    }
    if (args.query) {
      const like = `%${args.query.replace(/[\\%_]/g, m => `\\${m}`)}%`
      where.push('(e.title LIKE ? ESCAPE \'\\\' OR COALESCE(e.custom_title, \'\') LIKE ? ESCAPE \'\\\' OR COALESCE(e.description, \'\') LIKE ? ESCAPE \'\\\')')
      params.push(like, like, like)
    }
    const order = range ? 'ASC' : 'DESC'
    const rows = await ctx.db.all<{
      id: string
      journal_date: string
      timestamp: string
      source: string
      category: string
      title: string
      custom_title: string | null
      description: string | null
      amount: number | null
      lat: number | null
      lng: number | null
      metadata_json: string | null
    }>(
      `SELECT e.id, e.journal_date, e.timestamp, e.source, e.category, e.title, e.custom_title, e.description,
              e.amount, e.lat, e.lng, e.metadata_json
       FROM timeline_events e WHERE ${where.join(' AND ')}
       ORDER BY e.timestamp ${order} LIMIT ?`,
      [...params, args.limit + 1]
    )
    const hasMore = rows.length > args.limit
    const items = rows.slice(0, args.limit)

    // 사진은 따로 모아서 붙임 (Turso 상관 서브쿼리 대신)
    const photosByEvent = new Map<string, { id: string, takenAt: string | null }[]>()
    for (let i = 0; i < items.length; i += 100) {
      const ids = items.slice(i, i + 100).map(r => r.id)
      if (!ids.length) continue
      const photos = await ctx.db.all<{ id: string, event_id: string, taken_at: string | null }>(
        `SELECT id, event_id, taken_at FROM event_photos WHERE event_id IN (${ids.map(() => '?').join(', ')})`,
        ids
      )
      for (const p of photos) {
        const list = photosByEvent.get(p.event_id) || []
        list.push({ id: p.id, takenAt: p.taken_at })
        photosByEvent.set(p.event_id, list)
      }
    }

    return toolText({
      range: range || 'all dates',
      count: items.length,
      hasMore,
      ...(hasMore ? { hint: 'More records exist. Narrow the range or raise limit (max 500).' } : {}),
      events: items.map((r) => {
        let endTime: string | undefined
        try {
          const meta = JSON.parse(r.metadata_json || '{}') as { endTime?: unknown }
          if (typeof meta.endTime === 'string') endTime = meta.endTime
        } catch { /* 메타데이터 없음 */ }
        return {
          id: r.id,
          date: r.journal_date,
          time: r.timestamp,
          ...(endTime ? { endTime } : {}),
          source: r.source,
          category: r.category,
          title: r.custom_title || r.title,
          ...(r.description ? { description: clip(r.description) } : {}),
          ...(r.amount ? { amount: r.amount } : {}),
          ...(r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : {}),
          ...(photosByEvent.has(r.id) ? { photos: photosByEvent.get(r.id) } : {})
        }
      })
    })
  }
})

const journalsTool = defineTool({
  name: 'glog_get_diaries',
  title: 'Read diary entries',
  description: 'Returns the user\'s diary entries (title, content, tags) for a date range (KST, at most 31 days; default today).',
  schema: z.object({
    from: dateStr.optional(),
    to: dateStr.optional()
  }),
  async run(ctx, args) {
    const range = resolveDateRange(args.from, args.to)!
    const entries = (await listJournals(ctx.db, ctx.userId))
      .filter(j => j.date >= range.from && j.date <= range.to && (j.title?.trim() || j.content?.trim()))
      .sort((a, b) => a.date.localeCompare(b.date))
    return toolText({
      range,
      count: entries.length,
      diaries: entries.map(j => ({
        date: j.date,
        title: j.title || '',
        content: clip(j.content, 8000),
        tags: j.tags || ''
      }))
    })
  }
})

const locationsTool = defineTool({
  name: 'glog_list_locations',
  title: 'List GPS points',
  description: 'Returns raw GPS points from the user\'s phones (OwnTracks) in time order: time (UTC), lat, lng, accuracy in meters, device. Use from/to (KST days) or days. Results come in pages: when hasMore is true, call again with after = next.',
  schema: z.object({
    from: dateStr.optional(),
    to: dateStr.optional(),
    days: z.number().int().min(1).max(31).optional().describe('The last N days including today'),
    after: z.number().int().min(0).optional().describe('Continue after this point id (from next)'),
    maxAccuracy: z.number().min(1).max(100000).optional().describe('Skip points less accurate than this many meters'),
    limit: z.number().int().min(1).max(2000).default(500)
  }),
  async run(ctx, args) {
    let range
    try {
      range = resolveExportRange({ from: args.from, to: args.to, days: args.days, tz: 'Asia/Seoul' })
    } catch {
      throw new McpToolError('기간이 올바르지 않습니다. from 은 to 보다 앞이어야 합니다.')
    }
    const { points, hasMore, next } = await queryUserLocations(ctx.db, ctx.userId, {
      range,
      after: args.after,
      maxAccuracy: args.maxAccuracy,
      limit: args.limit
    })
    return toolText({
      range: range.label,
      count: points.length,
      hasMore,
      next,
      points: points.map(p => ({ t: p.time, lat: p.lat, lng: p.lng, acc: p.accuracy, dev: p.device }))
    })
  }
})

const listFilesTool = defineTool({
  name: 'glog_list_storage_files',
  title: 'List storage files',
  description: 'Lists files in the user\'s personal storage bucket. Pick a folder kind (photos, memos, timeline, track) or a path prefix relative to the storage root. Paths returned can be passed to glog_read_storage_file.',
  schema: z.object({
    folder: z.enum(FOLDER_KINDS).optional(),
    prefix: z.string().max(300).optional().describe('Path prefix relative to the storage root, e.g. "memos/2026/12/"'),
    limit: z.number().int().min(1).max(1000).default(200)
  }),
  async run(ctx, args) {
    const storage = await requireStorage(ctx)
    const prefixes = args.prefix
      ? [toStorageKey(storage, args.prefix)]
      : args.folder
        ? storage.folderLists[args.folder]
        : [storage.rootFolder]
    if (!prefixes.length) throw new McpToolError(`이 저장소에는 ${args.folder} 폴더가 지정되어 있지 않습니다.`)

    const files: { path: string, size: number, lastModified: string | null }[] = []
    let truncated = false
    for (const prefix of prefixes) {
      const remaining = args.limit - files.length
      if (remaining <= 0) {
        truncated = true
        break
      }
      const res = await listS3Objects(storage.s3, prefix, { maxObjects: remaining })
      truncated ||= res.truncated
      for (const obj of res.objects) {
        if (obj.key.endsWith('/')) continue
        files.push({ path: relativeKey(storage, obj.key), size: obj.size, lastModified: obj.lastModified })
      }
    }
    return toolText({ count: files.length, truncated, files })
  }
})

const readFileTool = defineTool({
  name: 'glog_read_storage_file',
  title: 'Read a storage file',
  description: `Reads one file from the personal storage bucket by its path (relative to the storage root). Text files (json, jsonl, txt, md, csv, gpx, …) return up to ${MAX_TEXT_BYTES / 1024}KB of text; jpg/png/gif/webp images up to ${MAX_IMAGE_BYTES / 1024 / 1024}MB are returned as images.`,
  schema: z.object({
    path: z.string().min(1).max(500)
  }),
  async run(ctx, args) {
    const storage = await requireStorage(ctx)
    const key = toStorageKey(storage, args.path)
    const ext = extOf(key)
    const label = relativeKey(storage, key)
    if (IMAGE_TYPES[ext]) return readImage(storage, key, IMAGE_TYPES[ext]!, label)
    if (!TEXT_EXTENSIONS.has(ext)) {
      throw new McpToolError(`${ext || '확장자 없는'} 파일은 읽을 수 없습니다. 텍스트(json, txt, md, csv …)나 jpg/png/gif/webp 이미지만 읽습니다.`)
    }
    let result
    try {
      result = await getS3ObjectRangeWithMeta(storage.s3, key, MAX_TEXT_BYTES)
    } catch (err) {
      throw new McpToolError(`파일을 읽지 못했습니다: ${label} (${err instanceof Error ? err.message : String(err)})`)
    }
    const text = new TextDecoder('utf-8', { fatal: false }).decode(result.buffer)
    const cut = result.totalSize > result.buffer.length
    return {
      content: [{
        type: 'text',
        text: `${label} (${result.totalSize} bytes${cut ? `, first ${result.buffer.length} bytes shown` : ''})\n\n${text}`
      }]
    }
  }
})

const photoTool = defineTool({
  name: 'glog_get_photo',
  title: 'Open a photo',
  description: `Opens one of the user's photos by id (ids come from glog_list_events). Returns the image (jpg/png/gif/webp up to ${MAX_IMAGE_BYTES / 1024 / 1024}MB) with when and where it was taken.`,
  schema: z.object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/)
  }),
  async run(ctx, args) {
    const photo = await ctx.db.get<{
      file_path: string
      mime_type: string
      original_name: string
      storage_type: string | null
      taken_at: string | null
      lat: number | null
      lng: number | null
      caption: string | null
    }>(
      `SELECT file_path, mime_type, original_name, COALESCE(storage_type, 's3_ref') AS storage_type, taken_at, lat, lng, caption
       FROM event_photos WHERE id = ? AND user_id = ?`,
      [args.id, ctx.userId]
    )
    if (!photo) throw new McpToolError('사진을 찾을 수 없습니다. (본인 사진만 열 수 있습니다)')
    if (photo.storage_type !== 's3' && photo.storage_type !== 's3_ref') throw new McpToolError('개인 저장소에 있는 사진만 열 수 있습니다.')
    const mimeType = IMAGE_TYPES[extOf(photo.file_path)] || (Object.values(IMAGE_TYPES).includes(photo.mime_type) ? photo.mime_type : '')
    if (!mimeType) throw new McpToolError(`${photo.mime_type || extOf(photo.file_path)} 형식 사진은 AI 에 보낼 수 없습니다. (jpg/png/gif/webp 만)`)
    const storage = await requireStorage(ctx)
    const where = photo.lat !== null && photo.lng !== null ? `, at ${photo.lat},${photo.lng}` : ''
    return readImage(storage, photo.file_path, mimeType, `${photo.original_name}${photo.taken_at ? `, taken ${photo.taken_at}` : ''}${where}${photo.caption ? ` — ${photo.caption}` : ''}`)
  }
})

const TOOLS = [overviewTool, listEventsTool, journalsTool, locationsTool, listFilesTool, readFileTool, photoTool] as ToolDef<z.ZodType>[]

function toToolInfo(tool: ToolDef<z.ZodType>): McpToolInfo {
  const { $schema: _ignored, ...inputSchema } = z.toJSONSchema(tool.schema, { io: 'input' }) as Record<string, unknown>
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema,
    annotations: { readOnlyHint: true, openWorldHint: false }
  }
}

export const MCP_TOOL_INFOS: McpToolInfo[] = TOOLS.map(toToolInfo)

export function createGlogMcpServer(ctx: McpContext): McpServerDef {
  return {
    name: 'glog',
    version: '1.0.0',
    instructions: 'GLog is the user\'s personal life log: places visited, GPS tracks, memos, expenses, diary entries, photos and files in their own storage bucket. All tools are read-only and return only this user\'s own data. Call glog_overview first to see what exists and today\'s date. Dates are KST (Asia/Seoul) calendar days.',
    tools: MCP_TOOL_INFOS,
    async callTool(name, rawArgs) {
      const tool = TOOLS.find(t => t.name === name)!
      const parsed = tool.schema.safeParse(rawArgs)
      if (!parsed.success) {
        const detail = parsed.error.issues.map(i => `${i.path.join('.') || 'arguments'}: ${i.message}`).join('; ')
        throw new McpToolError(`입력이 올바르지 않습니다. ${detail}`)
      }
      return tool.run(ctx, parsed.data)
    }
  }
}

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { COMMON_SCHEMA_SQL, COMMON_TABLE_MARKERS } from './commonSchema'
import { createClient as createHttpClient, type Client, type InValue, type ResultSet, type Transaction } from '@libsql/client/http'

export type SqlArg = InValue | undefined

export interface WaylogQueryRunner {
  get<T = Record<string, unknown>>(sql: string, args?: SqlArg[]): Promise<T | undefined>
  all<T = Record<string, unknown>>(sql: string, args?: SqlArg[]): Promise<T[]>
  run(sql: string, args?: SqlArg[]): Promise<{ changes: number, lastInsertRowid?: bigint }>
}

export interface WaylogDb extends WaylogQueryRunner {
  readonly isCloud: boolean
  readonly isVercel: boolean
  readonly provider: 'turso' | 'local-libsql'
  readonly dbTargetLabel: string
  readonly rawClient: Client
  exec(sql: string): Promise<void>
  batch(statements: { sql: string, args?: SqlArg[] }[]): Promise<void>
  transaction<T>(fn: (tx: WaylogQueryRunner) => Promise<T>): Promise<T>
}

export function isVercelEnvironment(): boolean {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV)
}

function sanitizeArgs(args?: SqlArg[]): InValue[] {
  if (!args || args.length === 0) return []
  return args.map(v => (v === undefined ? null : v))
}

function rowsToObjects<T = Record<string, unknown>>(rs: ResultSet): T[] {
  const cols = rs.columns || []
  return rs.rows.map((row) => {
    const obj: Record<string, unknown> = {}
    for (let i = 0; i < cols.length; i++) {
      const val = row[i]
      obj[cols[i]!] = typeof val === 'bigint' ? Number(val) : val
    }
    return obj as T
  })
}

function wrapRunner(executor: Client | Transaction): WaylogQueryRunner {
  return {
    async get<T = Record<string, unknown>>(sql: string, args?: SqlArg[]): Promise<T | undefined> {
      const rs = await executor.execute({ sql, args: sanitizeArgs(args) })
      if (!rs.rows || rs.rows.length === 0) return undefined
      return rowsToObjects<T>(rs)[0]
    },
    async all<T = Record<string, unknown>>(sql: string, args?: SqlArg[]): Promise<T[]> {
      const rs = await executor.execute({ sql, args: sanitizeArgs(args) })
      return rowsToObjects<T>(rs)
    },
    async run(sql: string, args?: SqlArg[]): Promise<{ changes: number, lastInsertRowid?: bigint }> {
      const rs = await executor.execute({ sql, args: sanitizeArgs(args) })
      return {
        changes: Number(rs.rowsAffected || 0),
        lastInsertRowid: rs.lastInsertRowid
      }
    }
  }
}

let rawClientInstance: Client | null = null
let resolvedMeta: { isCloud: boolean, provider: 'turso' | 'local-libsql', dbTargetLabel: string } | null = null
let dbInitPromise: Promise<WaylogDb> | null = null

export function getRawLibsqlClient(): Client {
  if (rawClientInstance) return rawClientInstance

  const tursoUrl = (process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL || '').trim()
  const tursoToken = (process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN || '').trim()
  const isVercel = isVercelEnvironment()

  if (tursoUrl) {
    // Vercel Serverless에서는 WebSocket 대신 순수 HTTP(Hrana v2) 클라이언트 사용 (네이티브 바이너리 불필요)
    const normalizedUrl = /^libsql:\/\//i.test(tursoUrl)
      ? tursoUrl.replace(/^libsql:\/\//i, 'https://')
      : tursoUrl

    rawClientInstance = createHttpClient({
      url: normalizedUrl,
      authToken: tursoToken || undefined
    })
    const hostLabel = tursoUrl.replace(/^(libsql|https?):\/\//i, '').split('/')[0] || 'turso'
    resolvedMeta = {
      isCloud: true,
      provider: 'turso',
      dbTargetLabel: `Turso Cloud (${hostLabel})`
    }
    return rawClientInstance
  }

  if (isVercel) {
    throw new Error(
      'Vercel 환경에서는 TURSO_DATABASE_URL 및 TURSO_AUTH_TOKEN 환경변수가 필수입니다. Vercel 프로젝트 설정에서 Turso DB 정보를 등록해주세요.'
    )
  }

  const dataDir = path.resolve(process.cwd(), 'data')
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }
  const dbPath = path.join(dataDir, 'lifelog.db')
  const localRequire = createRequire(import.meta.url)
  const localLibsqlPkg = '@libsql/' + 'client'
  const { createClient: createLocalClient } = localRequire(localLibsqlPkg) as {
    createClient: (cfg: { url: string }) => Client
  }
  rawClientInstance = createLocalClient({
    url: pathToFileURL(dbPath).href
  })
  resolvedMeta = {
    isCloud: false,
    provider: 'local-libsql',
    dbTargetLabel: './data/lifelog.db (Local libSQL)'
  }
  return rawClientInstance
}

function buildWaylogDb(client: Client): WaylogDb {
  const runner = wrapRunner(client)
  const meta = resolvedMeta || {
    isCloud: false,
    provider: 'local-libsql' as const,
    dbTargetLabel: './data/lifelog.db'
  }

  return {
    isCloud: meta.isCloud,
    isVercel: isVercelEnvironment(),
    provider: meta.provider,
    dbTargetLabel: meta.dbTargetLabel,
    rawClient: client,
    ...runner,
    async exec(sql: string) {
      await client.executeMultiple(sql)
    },
    async batch(statements: { sql: string, args?: SqlArg[] }[]) {
      if (!statements || statements.length === 0) return
      await client.batch(
        statements.map(s => ({ sql: s.sql, args: sanitizeArgs(s.args) })),
        'write'
      )
    },
    async transaction<T>(fn: (tx: WaylogQueryRunner) => Promise<T>): Promise<T> {
      const tx = await client.transaction('write')
      try {
        const result = await fn(wrapRunner(tx))
        await tx.commit()
        return result
      } catch (err) {
        try {
          await tx.rollback()
        } catch { /* ignore */ }
        throw err
      }
    }
  }
}

export async function getDb(): Promise<WaylogDb> {
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      const client = getRawLibsqlClient()
      const db = buildWaylogDb(client)
      await initializeSchema(db)
      return db
    })().catch((err) => {
      dbInitPromise = null
      throw err
    })
  }
  return dbInitPromise
}

// 테이블/컬럼/인덱스 추가 시 반드시 버전을 올려야 기존 DB(Turso 포함)가 fast-path를 통과하지 않고 DDL을 적용함
const SCHEMA_FAST_VERSION = '20261230_common_schema_v1'

async function initializeSchema(db: WaylogDb) {
  // Fast-path: 최신 스키마 버전이 이미 적용된 DB(특히 Turso Cloud 콜드 스타트)는
  // 22회 직렬 DDL/PRAGMA/마이그레이션 왕복 대신 단 1회 SELECT로 즉시 통과
  try {
    const ready = await db.get<{ ok: number }>(
      'SELECT 1 as ok FROM schema_migrations WHERE id = ?',
      [SCHEMA_FAST_VERSION]
    )
    if (ready) {
      if (!db.isCloud) {
        try {
          await db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
        } catch { /* ignore */ }
      }
      return
    }
  } catch {
    // 최초 빈 DB 등 schema_migrations 테이블이 아직 없는 경우 아래 전체 초기화 진행
  }

  if (!db.isCloud) {
    try {
      await db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    } catch { /* ignore */ }
  } else {
    try {
      await db.exec('PRAGMA foreign_keys = ON;')
    } catch { /* ignore */ }
  }

  await assertCommonTables(db)

  // 앱(GTrace)과 구조가 같은 테이블 일곱 개
  await db.exec(COMMON_SCHEMA_SQL)

  await db.exec(`
    -- 사용자별 일기 반영 상태
    CREATE TABLE IF NOT EXISTS journal_applied_events (
      user_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      journal_date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, event_id)
    );
    CREATE INDEX IF NOT EXISTS idx_journal_applied_user_date ON journal_applied_events(user_id, journal_date);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS user (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      emailVerified INTEGER NOT NULL DEFAULT 0,
      image TEXT,
      admin_yn TEXT NOT NULL DEFAULT 'N',
      color TEXT DEFAULT NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS session (
      id TEXT PRIMARY KEY NOT NULL,
      expiresAt DATETIME NOT NULL,
      token TEXT NOT NULL UNIQUE,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      ipAddress TEXT,
      userAgent TEXT,
      userId TEXT NOT NULL,
      activeOrganizationId TEXT DEFAULT NULL,
      FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS account (
      id TEXT PRIMARY KEY NOT NULL,
      accountId TEXT NOT NULL,
      providerId TEXT NOT NULL,
      userId TEXT NOT NULL,
      accessToken TEXT,
      refreshToken TEXT,
      idToken TEXT,
      accessTokenExpiresAt DATETIME,
      refreshTokenExpiresAt DATETIME,
      scope TEXT,
      password TEXT,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verification (
      id TEXT PRIMARY KEY NOT NULL,
      identifier TEXT NOT NULL,
      value TEXT NOT NULL,
      expiresAt DATETIME NOT NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS organization (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      logo TEXT,
      createdAt DATETIME NOT NULL,
      metadata TEXT
    );

    CREATE TABLE IF NOT EXISTS member (
      id TEXT PRIMARY KEY NOT NULL,
      organizationId TEXT NOT NULL,
      userId TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      createdAt DATETIME NOT NULL,
      FOREIGN KEY (organizationId) REFERENCES organization(id) ON DELETE CASCADE,
      FOREIGN KEY (userId) REFERENCES user(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS invitation (
      id TEXT PRIMARY KEY NOT NULL,
      organizationId TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      expiresAt DATETIME NOT NULL,
      createdAt DATETIME NOT NULL,
      inviterId TEXT NOT NULL,
      FOREIGN KEY (organizationId) REFERENCES organization(id) ON DELETE CASCADE,
      FOREIGN KEY (inviterId) REFERENCES user(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_member_org ON member(organizationId);
    CREATE INDEX IF NOT EXISTS idx_member_user ON member(userId);
    CREATE INDEX IF NOT EXISTS idx_invitation_org ON invitation(organizationId);
    CREATE INDEX IF NOT EXISTS idx_invitation_email ON invitation(email);

    CREATE TABLE IF NOT EXISTS user_devices (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      organization_id TEXT DEFAULT NULL,
      owntracks_username TEXT NOT NULL,
      device_id TEXT NOT NULL,
      tracker_id TEXT DEFAULT '',
      device_name TEXT NOT NULL,
      color TEXT DEFAULT '#4f46e5',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE,
      FOREIGN KEY (organization_id) REFERENCES organization(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS user_owntracks_places (
      user_id TEXT NOT NULL,
      location_id INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, location_id),
      FOREIGN KEY (location_id) REFERENCES location_cache(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_user_owntracks_places_user ON user_owntracks_places(user_id);

    -- 동기화 알림 웹훅 (POST /api/hooks/sync): pending 은 대기 중인 작업, lease_until(ms) 은 실행 중 표시
    CREATE TABLE IF NOT EXISTS user_sync_webhooks (
      user_id TEXT PRIMARY KEY NOT NULL,
      token TEXT NOT NULL UNIQUE,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_received_at DATETIME DEFAULT NULL,
      received_count INTEGER NOT NULL DEFAULT 0,
      pending TEXT NOT NULL DEFAULT '',
      lease_until INTEGER NOT NULL DEFAULT 0,
      last_gps_at INTEGER NOT NULL DEFAULT 0,
      last_result TEXT DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
    );

    -- 데이터 내보내기 API 키 (다른 앱이 내 데이터를 받아 감. 사용자당 여러 개 발급 가능). 키는 해시만 저장 (server/utils/exportKey.ts)
    CREATE TABLE IF NOT EXISTS user_export_keys (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      token_hash TEXT NOT NULL UNIQUE,
      token_hint TEXT NOT NULL DEFAULT '',
      last_used_at DATETIME DEFAULT NULL,
      use_count INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
    );

    -- 개인 저장소 (S3 호환 · R2). 비밀 키는 암호화해 저장 (server/utils/userStorage.ts)
    CREATE TABLE IF NOT EXISTS user_storages (
      user_id TEXT PRIMARY KEY NOT NULL,
      endpoint TEXT NOT NULL,
      bucket TEXT NOT NULL,
      region TEXT NOT NULL DEFAULT 'auto',
      access_key_id TEXT NOT NULL,
      secret_enc TEXT NOT NULL,
      root_folder TEXT NOT NULL DEFAULT '',
      read_only INTEGER NOT NULL DEFAULT 0,
      gsync_url TEXT DEFAULT NULL,
      gsync_link_id TEXT DEFAULT NULL,
      gsync_token_enc TEXT DEFAULT NULL,
      gsync_secret_enc TEXT DEFAULT NULL,
      gsync_linked_at DATETIME DEFAULT NULL,
      storage_provider TEXT NOT NULL DEFAULT 'gsync',
      track_folder TEXT NOT NULL DEFAULT '',
      timeline_folder TEXT NOT NULL DEFAULT '',
      photos_folder TEXT NOT NULL DEFAULT '',
      memos_folder TEXT NOT NULL DEFAULT '',
      drafts_folder TEXT NOT NULL DEFAULT '',
      gsync_folders_json TEXT DEFAULT NULL,
      place_groups_json TEXT DEFAULT NULL,
      last_checked_at DATETIME DEFAULT NULL,
      last_error TEXT DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
    );

    -- 개인 저장소에서 이미 가져온 파일 (바뀐 파일만 다시 읽기)
    CREATE TABLE IF NOT EXISTS user_storage_files (
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      object_key TEXT NOT NULL,
      etag TEXT NOT NULL DEFAULT '',
      size INTEGER NOT NULL DEFAULT 0,
      processed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, kind, object_key)
    );

    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_user_devices_user ON user_devices(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_devices_username ON user_devices(owntracks_username);
    CREATE INDEX IF NOT EXISTS idx_user_devices_device ON user_devices(device_id);
  `)

  // 테이블당 1회씩 병렬로 PRAGMA table_info 조회 (기존 13회 직렬 왕복 제거)
  const requiredColumns: Array<{ table: string, column: string, definition: string }> = [
    { table: 'user', column: 'admin_yn', definition: 'TEXT NOT NULL DEFAULT \'N\'' },
    { table: 'session', column: 'activeOrganizationId', definition: 'TEXT DEFAULT NULL' },
    { table: 'user_devices', column: 'organization_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'user_owntracks_places', column: 'enabled', definition: 'INTEGER NOT NULL DEFAULT 1' },
    // 기기별 OwnTracks 수신 토큰 (NULL = 미발급, QR 을 열 때 발급) · 수신 시 확정된 소유자/기기
    { table: 'user_devices', column: 'ingest_token', definition: 'TEXT DEFAULT NULL' },
    // 개인 색 (사용자마다 하나, NULL = 예전 기기 색 → 기본 색)
    { table: 'user', column: 'color', definition: 'TEXT DEFAULT NULL' },
    // 개인 저장소 루트 폴더 (타임라인 · 사진 · 메모 폴더는 이 아래)
    { table: 'user_storages', column: 'root_folder', definition: 'TEXT NOT NULL DEFAULT \'\'' },
    // gsync 연결 코드로 등록 (읽기 전용 키 · 알림 서명 비밀 값 · 앱 토큰은 암호화)
    { table: 'user_storages', column: 'read_only', definition: 'INTEGER NOT NULL DEFAULT 0' },
    { table: 'user_storages', column: 'gsync_url', definition: 'TEXT DEFAULT NULL' },
    { table: 'user_storages', column: 'gsync_link_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'user_storages', column: 'gsync_token_enc', definition: 'TEXT DEFAULT NULL' },
    { table: 'user_storages', column: 'gsync_secret_enc', definition: 'TEXT DEFAULT NULL' },
    { table: 'user_storages', column: 'gsync_linked_at', definition: 'DATETIME DEFAULT NULL' },
    { table: 'user_storages', column: 'track_folder', definition: 'TEXT NOT NULL DEFAULT \'\'' },
    { table: 'user_storages', column: 'drafts_folder', definition: 'TEXT NOT NULL DEFAULT \'\'' },
    { table: 'user_storages', column: 'storage_provider', definition: 'TEXT NOT NULL DEFAULT \'gsync\'' },
    { table: 'user_storages', column: 'gsync_folders_json', definition: 'TEXT DEFAULT NULL' },
    // 앱에 보낼 시스템 장소 묶음 (place_groups.uid 목록)
    { table: 'user_storages', column: 'place_groups_json', definition: 'TEXT DEFAULT NULL' }
  ]

  const uniqueTables = Array.from(new Set(requiredColumns.map(c => c.table)))
  const tableColEntries = await Promise.all(
    uniqueTables.map(async (table) => {
      const cols = await db.all<{ name: string }>(`PRAGMA table_info(${table})`)
      return [table, new Set(cols.map(c => c.name))] as const
    })
  )
  const tableColMap = new Map<string, Set<string>>(tableColEntries)

  const alterStatements: string[] = []
  for (const { table, column, definition } of requiredColumns) {
    if (!tableColMap.get(table)?.has(column)) {
      alterStatements.push(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`)
    }
  }
  if (alterStatements.length > 0) {
    await db.exec(alterStatements.join('\n'))
  }

  await db.exec(`
    CREATE INDEX IF NOT EXISTS idx_user_devices_org ON user_devices(organization_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_user_devices_ingest_token ON user_devices(ingest_token) WHERE ingest_token IS NOT NULL;
  `)

  const defaultChromePath = !db.isVercel && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Default', 'History')
    : ''

  await db.batch([
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['chrome_path', defaultChromePath] },
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['chrome_enabled', db.isVercel ? 'false' : 'true'] },
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['timeline_enabled', 'true'] }
  ])

  await db.exec('CREATE INDEX IF NOT EXISTS idx_user_export_keys_user ON user_export_keys(user_id, created_at DESC);')
  await db.run('INSERT OR IGNORE INTO schema_migrations (id) VALUES (?)', [SCHEMA_FAST_VERSION])
}

/**
 * 옛 구조의 테이블이 남아 있으면 멈춤. 자료를 지워야 바꿀 수 있어 배포만으로는 바꾸지 않는다
 * (백업한 뒤 scripts/reset-common-tables.mjs 로 비우고 새로 만듦)
 */
async function assertCommonTables(db: WaylogDb) {
  for (const [table, column] of Object.entries(COMMON_TABLE_MARKERS)) {
    const cols = await db.all<{ name: string }>(`PRAGMA table_info(${table})`)
    if (cols.length > 0 && !cols.some(c => c.name === column)) {
      throw new Error(`${table} 테이블이 옛 구조입니다. 백업한 뒤 scripts/reset-common-tables.mjs 를 실행해 주세요.`)
    }
  }
}

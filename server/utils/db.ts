import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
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
const SCHEMA_FAST_VERSION = '20261229_place_groups_v2'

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

  await db.exec(`
    CREATE TABLE IF NOT EXISTS journals (
      date TEXT PRIMARY KEY,
      title TEXT DEFAULT '',
      content TEXT DEFAULT '',
      weather TEXT DEFAULT 'sunny',
      mood TEXT DEFAULT 'good',
      tags TEXT DEFAULT '',
      user_id TEXT DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 사용자별 개인 일기 (journals 는 날짜 기준 레거시 테이블 — timeline_events FK 대상·레거시 본문 보관용)
    CREATE TABLE IF NOT EXISTS user_journals (
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      title TEXT DEFAULT '',
      content TEXT DEFAULT '',
      weather TEXT DEFAULT 'sunny',
      mood TEXT DEFAULT 'good',
      tags TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, date)
    );

    -- 사용자별 일기 반영 상태 (timeline_events.is_applied 는 레거시, 마이그레이션 전 호환용)
    CREATE TABLE IF NOT EXISTS journal_applied_events (
      user_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      journal_date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, event_id)
    );
    CREATE INDEX IF NOT EXISTS idx_journal_applied_user_date ON journal_applied_events(user_id, journal_date);

    CREATE TABLE IF NOT EXISTS timeline_events (
      id TEXT PRIMARY KEY,
      journal_date TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      source TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      custom_title TEXT DEFAULT NULL,
      description TEXT DEFAULT '',
      amount INTEGER,
      lat REAL,
      lng REAL,
      metadata_json TEXT DEFAULT '{}',
      is_hidden INTEGER DEFAULT 0,
      is_applied INTEGER DEFAULT 0,
      user_id TEXT DEFAULT NULL,
      device_id TEXT DEFAULT NULL,
      FOREIGN KEY(journal_date) REFERENCES journals(date) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_events_date ON timeline_events(journal_date);
    CREATE INDEX IF NOT EXISTS idx_events_timestamp ON timeline_events(timestamp);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS location_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coord_key TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      title TEXT NOT NULL,
      address TEXT NOT NULL,
      source TEXT NOT NULL,
      radius INTEGER NOT NULL DEFAULT 30,
      user_id TEXT NOT NULL DEFAULT 'system',
      organization_id TEXT DEFAULT NULL,
      group_name TEXT DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 장소 묶음 (예: 네이버 저장, 재난_사찰). 한 장소가 여러 묶음에 들 수 있음
    -- is_origin = 1: 이 묶음을 가져오면서 새로 생긴 장소 (묶음을 지울 때 함께 지움)
    CREATE TABLE IF NOT EXISTS location_cache_groups (
      location_id INTEGER NOT NULL,
      group_name TEXT NOT NULL,
      is_origin INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (location_id, group_name)
    );
    CREATE INDEX IF NOT EXISTS idx_location_cache_groups_name ON location_cache_groups(group_name);

    CREATE INDEX IF NOT EXISTS idx_location_cache_coords ON location_cache(lat, lng);
    CREATE INDEX IF NOT EXISTS idx_location_cache_coord_key ON location_cache(coord_key);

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

    CREATE TABLE IF NOT EXISTS event_photos (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      journal_date TEXT NOT NULL,
      file_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER DEFAULT 0,
      lat REAL,
      lng REAL,
      taken_at TEXT,
      caption TEXT DEFAULT '',
      storage_type TEXT DEFAULT 'local_upload',
      external_path TEXT DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (event_id) REFERENCES timeline_events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS owntracks_points (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT DEFAULT 'owntracks',
      timestamp TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      accuracy REAL,
      altitude REAL,
      speed REAL,
      battery INTEGER,
      device_id TEXT DEFAULT '',
      tracker_id TEXT DEFAULT '',
      username TEXT DEFAULT '',
      raw_json TEXT DEFAULT '{}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_event_photos_event ON event_photos(event_id);
    CREATE INDEX IF NOT EXISTS idx_event_photos_date ON event_photos(journal_date);
    CREATE INDEX IF NOT EXISTS idx_user_devices_user ON user_devices(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_devices_username ON user_devices(owntracks_username);
    CREATE INDEX IF NOT EXISTS idx_user_devices_device ON user_devices(device_id);
    CREATE INDEX IF NOT EXISTS idx_owntracks_points_ts ON owntracks_points(timestamp);
    CREATE INDEX IF NOT EXISTS idx_owntracks_points_device ON owntracks_points(device_id);
  `)

  // 테이블당 1회씩 병렬로 PRAGMA table_info 조회 (기존 13회 직렬 왕복 제거)
  const requiredColumns: Array<{ table: string, column: string, definition: string }> = [
    { table: 'user', column: 'admin_yn', definition: 'TEXT NOT NULL DEFAULT \'N\'' },
    { table: 'session', column: 'activeOrganizationId', definition: 'TEXT DEFAULT NULL' },
    { table: 'user_devices', column: 'organization_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'timeline_events', column: 'is_hidden', definition: 'INTEGER DEFAULT 0' },
    { table: 'timeline_events', column: 'custom_title', definition: 'TEXT DEFAULT NULL' },
    { table: 'timeline_events', column: 'user_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'timeline_events', column: 'device_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'timeline_events', column: 'is_applied', definition: 'INTEGER DEFAULT 0' },
    // 메모·지출 등 개인 항목의 조직 공유 여부 (NULL/0 = 비공유, 방문 기록은 항상 공유)
    { table: 'timeline_events', column: 'is_shared', definition: 'INTEGER DEFAULT NULL' },
    { table: 'journals', column: 'user_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'location_cache', column: 'radius', definition: 'INTEGER DEFAULT 30' },
    { table: 'location_cache', column: 'user_id', definition: 'TEXT NOT NULL DEFAULT \'system\'' },
    { table: 'location_cache', column: 'organization_id', definition: 'TEXT DEFAULT NULL' },
    // 더 이상 쓰지 않음: location_cache_groups 로 옮김. 옮기기 전 DB 를 읽으려고 남겨 둠
    { table: 'location_cache', column: 'group_name', definition: 'TEXT DEFAULT NULL' },
    { table: 'user_owntracks_places', column: 'enabled', definition: 'INTEGER NOT NULL DEFAULT 1' },
    { table: 'event_photos', column: 'storage_type', definition: 'TEXT DEFAULT \'local_upload\'' },
    { table: 'event_photos', column: 'external_path', definition: 'TEXT DEFAULT NULL' },
    // 사진 소유자 (NULL = 레거시, 연결된 이벤트 소유자를 따름) · 공유 여부 (NULL/1 = 공유)
    { table: 'event_photos', column: 'user_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'event_photos', column: 'is_shared', definition: 'INTEGER DEFAULT NULL' },
    // 기기별 OwnTracks 수신 토큰 (NULL = 미발급, QR 을 열 때 발급) · 수신 시 확정된 소유자/기기
    { table: 'user_devices', column: 'ingest_token', definition: 'TEXT DEFAULT NULL' },
    { table: 'owntracks_points', column: 'user_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'owntracks_points', column: 'user_device_id', definition: 'TEXT DEFAULT NULL' },
    // 메시지·카드내역·메모가 연결된 방문 노드 (NULL = 미연결) · 연결 방식 ('auto' | 'manual', NULL = 아직 자동 연결 안 함)
    { table: 'timeline_events', column: 'node_event_id', definition: 'TEXT DEFAULT NULL' },
    { table: 'timeline_events', column: 'node_link_source', definition: 'TEXT DEFAULT NULL' },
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
    { table: 'owntracks_points', column: 'external_id', definition: 'TEXT DEFAULT NULL' }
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
    CREATE INDEX IF NOT EXISTS idx_events_node_link ON timeline_events(node_event_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_user_devices_ingest_token ON user_devices(ingest_token) WHERE ingest_token IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_owntracks_points_user ON owntracks_points(user_id);
    CREATE INDEX IF NOT EXISTS idx_events_user ON timeline_events(user_id);
    CREATE INDEX IF NOT EXISTS idx_events_device ON timeline_events(device_id);
    CREATE INDEX IF NOT EXISTS idx_events_applied ON timeline_events(is_applied);
    CREATE INDEX IF NOT EXISTS idx_events_date_ts ON timeline_events(journal_date, timestamp);
    CREATE INDEX IF NOT EXISTS idx_events_source_date ON timeline_events(source, journal_date);
    CREATE INDEX IF NOT EXISTS idx_event_photos_external ON event_photos(external_path);
    CREATE INDEX IF NOT EXISTS idx_location_cache_user ON location_cache(user_id);
    CREATE INDEX IF NOT EXISTS idx_location_cache_org ON location_cache(organization_id);
  `)

  const appliedMigrationRows = await db.all<{ id: string }>('SELECT id FROM schema_migrations')
  const appliedMigrations = new Set(appliedMigrationRows.map(r => r.id))

  const runMigrationOnce = async (migrationId: string, migrateFn: () => Promise<void>) => {
    if (appliedMigrations.has(migrationId)) return

    await migrateFn()
    await db.run('INSERT OR IGNORE INTO schema_migrations (id) VALUES (?)', [migrationId])
    appliedMigrations.add(migrationId)
  }

  await runMigrationOnce('20261207_backfill_is_applied_v1', async () => {
    const journals = await db.all<{ content: string }>(
      'SELECT content FROM journals WHERE content LIKE \'%<!-- id:%\''
    )
    const regex = /<!--\s*id:([^\s>]+)\s*-->/g
    const appliedIds = new Set<string>()
    for (const j of journals) {
      if (!j.content) continue
      regex.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = regex.exec(j.content)) !== null) {
        appliedIds.add(match[1]!)
      }
    }

    const idList = Array.from(appliedIds)
    const CHUNK_SIZE = 400
    for (let i = 0; i < idList.length; i += CHUNK_SIZE) {
      const chunk = idList.slice(i, i + CHUNK_SIZE)
      const placeholders = chunk.map(() => '?').join(',')
      await db.run(
        `UPDATE timeline_events SET is_applied = 1 WHERE id IN (${placeholders}) AND (is_applied IS NULL OR is_applied = 0)`,
        chunk
      )
    }
  })

  await runMigrationOnce('20261207_location_cache_radius_v1', async () => {
    await db.run('UPDATE location_cache SET radius = 30 WHERE radius IS NULL OR radius < 10')
  })

  // 기존 coord_key PK 구조를 순번(id INTEGER PRIMARY KEY AUTOINCREMENT) 구조로 1회 안전 마이그레이션
  await runMigrationOnce('20261211_location_cache_seq_pk_v1', async () => {
    const lcCols = await db.all<{ name: string, pk: number }>('PRAGMA table_info(location_cache)')
    const hasSeqIdPk = lcCols.some(c => c.name === 'id' && Number(c.pk) === 1)
    if (hasSeqIdPk) return

    await db.batch([
      { sql: 'DROP TABLE IF EXISTS location_cache_new' },
      {
        sql: `
          CREATE TABLE location_cache_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            coord_key TEXT NOT NULL,
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            title TEXT NOT NULL,
            address TEXT NOT NULL,
            source TEXT NOT NULL,
            radius INTEGER NOT NULL DEFAULT 30,
            user_id TEXT NOT NULL DEFAULT 'system',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
          )
        `
      },
      {
        sql: `
          INSERT INTO location_cache_new (coord_key, lat, lng, title, address, source, radius, user_id, created_at, updated_at)
          SELECT coord_key, lat, lng, title, address, source, COALESCE(radius, 30), COALESCE(NULLIF(TRIM(user_id), ''), 'system'), created_at, updated_at
          FROM location_cache
          ORDER BY created_at ASC, coord_key ASC
        `
      },
      { sql: 'DROP TABLE location_cache' },
      { sql: 'ALTER TABLE location_cache_new RENAME TO location_cache' },
      { sql: 'CREATE INDEX IF NOT EXISTS idx_location_cache_coords ON location_cache(lat, lng)' },
      { sql: 'CREATE INDEX IF NOT EXISTS idx_location_cache_coord_key ON location_cache(coord_key)' },
      { sql: 'CREATE INDEX IF NOT EXISTS idx_location_cache_user ON location_cache(user_id)' }
    ])
  })

  // location_cache.user_id의 NULL/빈값을 비-NULL 소유자 ID(지정된 admin_yn='Y' 관리자 또는 'system')로 백필
  // (보안상 user.admin_yn 자동 승격은 수행하지 않으며, 모든 사용자는 기본값 'N'으로 시작 후 DB에서 직접 'Y' 부여)
  await runMigrationOnce('20261211_user_admin_yn_and_location_owner_v1', async () => {
    const primaryAdmin = await db.get<{ id: string }>(
      'SELECT id FROM user WHERE UPPER(COALESCE(admin_yn, \'N\')) = \'Y\' ORDER BY createdAt ASC LIMIT 1'
    )
    const systemOwnerId = primaryAdmin?.id || 'system'

    await db.run(
      'UPDATE location_cache SET user_id = ? WHERE user_id IS NULL OR TRIM(user_id) = \'\'',
      [systemOwnerId]
    )
  })

  // 기존 저장된 위치 중 완전 중복(동일 스코프 + 동일 좌표 + 동일 표시명) 행 자동 정리 (우선순위 높은 출처 1건만 보존)
  await runMigrationOnce('20261211_dedup_exact_location_cache_v1', async () => {
    const allRows = await db.all<{
      id: number
      lat: number
      lng: number
      title: string
      address: string
      source: string
      user_id?: string | null
    }>('SELECT id, lat, lng, title, address, source, user_id FROM location_cache ORDER BY id ASC')

    const prio = (s: string) => (s === 'custom' ? 3 : ['naver', 'google', 'csv', 'import'].includes(s) ? 2 : s === 'kakao' ? 1 : 0)
    const sorted = [...allRows].sort((a, b) => {
      const pDiff = prio(b.source) - prio(a.source)
      return pDiff !== 0 ? pDiff : a.id - b.id
    })

    const seen = new Set<string>()
    const deleteIds: number[] = []
    for (const r of sorted) {
      const normTitle = String(r.title || '').trim().toLowerCase().replace(/\s+/g, '')
      const ownerScope = r.user_id || '__system__'
      const key = `${ownerScope}|${Number(r.lat).toFixed(5)},${Number(r.lng).toFixed(5)}|${normTitle}`
      if (seen.has(key)) {
        deleteIds.push(r.id)
      } else {
        seen.add(key)
      }
    }

    const CHUNK = 100
    for (let i = 0; i < deleteIds.length; i += CHUNK) {
      const chunk = deleteIds.slice(i, i + CHUNK)
      const placeholders = chunk.map(() => '?').join(',')
      await db.run(`DELETE FROM location_cache WHERE id IN (${placeholders})`, chunk)
    }
  })

  // 개인 저장소 단일화 이후 사용하지 않는 레거시 연동 테이블 및 설정 키 정리
  await runMigrationOnce('20261224_drop_legacy_tables_v1', async () => {
    await db.batch([
      { sql: 'DROP TABLE IF EXISTS user_whatsapp_links' },
      { sql: 'DROP TABLE IF EXISTS user_telegram_links' },
      { sql: 'DROP TABLE IF EXISTS user_expense_webhooks' },
      { sql: 'DROP TABLE IF EXISTS user_photo_webhooks' },
      {
        sql: `DELETE FROM settings WHERE key IN (
          'photo_library_paths', 'expense_webhook_token',
          'whatsapp_verify_token', 'whatsapp_app_secret', 'whatsapp_access_token',
          'whatsapp_allowed_numbers', 'whatsapp_user_map', 'whatsapp_business_number',
          'telegram_bot_token', 'telegram_bot_username', 'telegram_webhook_secret'
        )`
      }
    ])
  })

  const defaultChromePath = !db.isVercel && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Default', 'History')
    : ''

  await db.batch([
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['chrome_path', defaultChromePath] },
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['chrome_enabled', db.isVercel ? 'false' : 'true'] },
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['timeline_enabled', 'true'] }
  ])

  if (!db.isCloud) {
    await seedSampleDataIfEmpty(db)
  }

  // 기존 단일 키(user_id PK) 테이블을 다중 키(id PK + name) 구조로 무손실 마이그레이션
  const exportKeyCols = await db.all<{ name: string }>('PRAGMA table_info(user_export_keys)')
  if (exportKeyCols.length > 0 && !exportKeyCols.some(c => c.name === 'id')) {
    await db.exec(`
      CREATE TABLE user_export_keys_v2 (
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
      INSERT INTO user_export_keys_v2 (id, user_id, name, token_hash, token_hint, last_used_at, use_count, created_at)
      SELECT 'legacy_' || user_id, user_id, '', token_hash, token_hint, last_used_at, use_count, created_at
      FROM user_export_keys;
      DROP TABLE user_export_keys;
      ALTER TABLE user_export_keys_v2 RENAME TO user_export_keys;
    `)
  }
  await db.exec('CREATE INDEX IF NOT EXISTS idx_user_export_keys_user ON user_export_keys(user_id, created_at DESC);')
  await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_owntracks_points_user_ext ON owntracks_points(user_id, external_id) WHERE external_id IS NOT NULL;')

  // location_cache.group_name 을 연결 테이블로 복사. 새로 생긴 장소인지 확실한 CSV 만 is_origin = 1
  await runMigrationOnce('20261229_location_cache_groups_v1', async () => {
    await db.run(`
      INSERT OR IGNORE INTO location_cache_groups (location_id, group_name, is_origin)
      SELECT id, group_name, CASE WHEN source = 'csv' THEN 1 ELSE 0 END
      FROM location_cache
      WHERE group_name IS NOT NULL AND group_name != ''
    `)
  })

  await db.run('INSERT OR IGNORE INTO schema_migrations (id) VALUES (?)', [SCHEMA_FAST_VERSION])
}

async function seedSampleDataIfEmpty(db: WaylogDb) {
  const count = await db.get<{ count: number }>('SELECT COUNT(*) as count FROM journals')
  if (count && count.count > 0) return

  const today = '2026-09-06'
  await db.run(
    `INSERT INTO journals (date, title, content, weather, mood, tags)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      today,
      '주말 아침 커피와 라이프로그 시작',
      `## 오늘의 생각과 메모
- 오전 일찍 일어나 스타벅스에서 따뜻한 라떼를 마셨다.
- 점심에는 오랜만에 평양냉면을 먹었는데 육수가 아주 깔끔했다.
- 오후에는 교보문고에 들러서 신간 기술 서적들을 둘러보았다.
- 시간대별로 카드 결제와 방문 장소들을 타임라인에 모아보니 하루를 어떻게 보냈는지 한눈에 들어온다.`,
      'sunny',
      'excited',
      '주말,독서,산책'
    ]
  )

  const insertSql = `
    INSERT INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `
  await db.batch([
    {
      sql: insertSql,
      args: ['evt-1', today, '2026-09-06T09:15:00', 'timeline', 'location', '스타벅스 강남역점', '도보 이동 후 도착', null, 37.4979, 127.0276, JSON.stringify({ address: '서울시 서초구 강남대로' })]
    },
    {
      sql: insertSql,
      args: ['evt-2', today, '2026-09-06T09:20:00', 'card', 'expense', '스타벅스 카페라떼', '신한카드 결제', 5000, null, null, JSON.stringify({ category: '카페', payMethod: '신한카드' })]
    },
    {
      sql: insertSql,
      args: ['evt-3', today, '2026-09-06T10:30:00', 'chrome', 'browse', 'Nuxt 4 및 Nuxt UI 공식 문서 검색', 'https://nuxt.com/docs', null, null, null, JSON.stringify({ visitCount: 3, domain: 'nuxt.com' })]
    },
    {
      sql: insertSql,
      args: ['evt-4', today, '2026-09-06T12:30:00', 'card', 'meal', '을지면옥 평양냉면', '현대카드 결제', 15000, 37.5665, 126.992, JSON.stringify({ category: '식사', payMethod: '현대카드' })]
    },
    {
      sql: insertSql,
      args: ['evt-5', today, '2026-09-06T15:00:00', 'timeline', 'location', '교보문고 강남점', '서점 방문 및 도서 구매', 28000, 37.5036, 127.0246, JSON.stringify({ address: '서울시 서초구 강남대로 465' })]
    }
  ])
}

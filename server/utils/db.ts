import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  let dataDir = path.resolve(process.cwd(), 'data');
  if (process.env.APPDATA && (process.cwd().includes('Program Files') || !fs.existsSync(dataDir))) {
    const legacyDir = path.join(process.env.APPDATA, 'lifelog-journal', 'data');
    const waylogDir = path.join(process.env.APPDATA, 'waylog', 'data');
    dataDir = fs.existsSync(legacyDir) ? legacyDir : waylogDir;
  }
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, 'lifelog.db');
  dbInstance = new Database(dbPath);

  // 성능 최적화: WAL 모드 활성화
  dbInstance.pragma('journal_mode = WAL');
  dbInstance.pragma('foreign_keys = ON');

  // 테이블 생성
  initSchema(dbInstance);

  return dbInstance;
}

function initSchema(db: Database.Database) {
  // 1. 일기(Journals) 테이블
  db.exec(`
    CREATE TABLE IF NOT EXISTS journals (
      date TEXT PRIMARY KEY,
      title TEXT,
      content TEXT DEFAULT '',
      weather TEXT DEFAULT 'sunny',
      mood TEXT DEFAULT 'good',
      tags TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS timeline_events (
      id TEXT PRIMARY KEY,
      journal_date TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      source TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      amount INTEGER,
      lat REAL,
      lng REAL,
      metadata_json TEXT DEFAULT '{}',
      is_hidden INTEGER DEFAULT 0,
      is_applied INTEGER DEFAULT 0,
      FOREIGN KEY(journal_date) REFERENCES journals(date) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_events_date ON timeline_events(journal_date);
    CREATE INDEX IF NOT EXISTS idx_events_timestamp ON timeline_events(timestamp);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS location_cache (
      coord_key TEXT PRIMARY KEY,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      title TEXT NOT NULL,
      address TEXT NOT NULL,
      source TEXT NOT NULL,
      radius INTEGER NOT NULL DEFAULT 30,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_location_cache_coords ON location_cache(lat, lng);

    -- Better-Auth 인증 테이블 (SQLite 호환)
    CREATE TABLE IF NOT EXISTS user (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      emailVerified INTEGER NOT NULL DEFAULT 0,
      image TEXT,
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

    -- Better-Auth Organization 테이블 (GitHub 스타일 다중 조직 및 권한)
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

    -- 가족 구성원별 OwnTracks 기기 식별자 연동 테이블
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

    CREATE INDEX IF NOT EXISTS idx_event_photos_event ON event_photos(event_id);
    CREATE INDEX IF NOT EXISTS idx_event_photos_date ON event_photos(journal_date);
    CREATE INDEX IF NOT EXISTS idx_user_devices_user ON user_devices(user_id);
    CREATE INDEX IF NOT EXISTS idx_user_devices_username ON user_devices(owntracks_username);
    CREATE INDEX IF NOT EXISTS idx_user_devices_device ON user_devices(device_id);
  `);

  const ensureColumn = (table: string, column: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some(c => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  };

  ensureColumn('session', 'activeOrganizationId', 'TEXT DEFAULT NULL');
  ensureColumn('user_devices', 'organization_id', 'TEXT DEFAULT NULL');
  ensureColumn('timeline_events', 'is_hidden', 'INTEGER DEFAULT 0');
  ensureColumn('timeline_events', 'custom_title', 'TEXT DEFAULT NULL');
  ensureColumn('timeline_events', 'user_id', 'TEXT DEFAULT NULL');
  ensureColumn('timeline_events', 'device_id', 'TEXT DEFAULT NULL');
  ensureColumn('timeline_events', 'is_applied', 'INTEGER DEFAULT 0');
  ensureColumn('journals', 'user_id', 'TEXT DEFAULT NULL');
  ensureColumn('location_cache', 'radius', 'INTEGER DEFAULT 30');
  ensureColumn('event_photos', 'storage_type', "TEXT DEFAULT 'local_upload'");
  ensureColumn('event_photos', 'external_path', 'TEXT DEFAULT NULL');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_user_devices_org ON user_devices(organization_id);
    CREATE INDEX IF NOT EXISTS idx_events_user ON timeline_events(user_id);
    CREATE INDEX IF NOT EXISTS idx_events_device ON timeline_events(device_id);
    CREATE INDEX IF NOT EXISTS idx_events_applied ON timeline_events(is_applied);
    CREATE INDEX IF NOT EXISTS idx_event_photos_external ON event_photos(external_path);
  `);

  const runMigrationOnce = (migrationId: string, migrateFn: () => void) => {
    const exists = db.prepare('SELECT 1 FROM schema_migrations WHERE id = ?').get(migrationId);
    if (exists) return;

    const tx = db.transaction(() => {
      migrateFn();
      db.prepare('INSERT INTO schema_migrations (id) VALUES (?)').run(migrationId);
    });
    tx();
  };

  // 기존 일기 본문에 반영되어 있는 이벤트들을 is_applied = 1 로 1회 일괄 마킹 (500건 단위 청크 처리)
  runMigrationOnce('20261207_backfill_is_applied_v1', () => {
    const journals = db.prepare("SELECT content FROM journals WHERE content LIKE '%<!-- id:%'").all() as { content: string }[];
    const regex = /<!--\s*id:([^\s>]+)\s*-->/g;
    const appliedIds = new Set<string>();
    for (const j of journals) {
      if (!j.content) continue;
      regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(j.content)) !== null) {
        appliedIds.add(match[1]);
      }
    }

    const idList = Array.from(appliedIds);
    const CHUNK_SIZE = 500;
    for (let i = 0; i < idList.length; i += CHUNK_SIZE) {
      const chunk = idList.slice(i, i + CHUNK_SIZE);
      const placeholders = chunk.map(() => '?').join(',');
      db.prepare(
        `UPDATE timeline_events SET is_applied = 1 WHERE id IN (${placeholders}) AND (is_applied IS NULL OR is_applied = 0)`
      ).run(...chunk);
    }
  });

  // 기존 저장된 위치(location_cache) 행에 최소 기본 반경(30m) 채우기
  runMigrationOnce('20261207_location_cache_radius_v1', () => {
    db.exec('UPDATE location_cache SET radius = 30 WHERE radius IS NULL OR radius < 10;');
  });

  // 초기 설정값 주입 (없을 경우)
  const defaultChromePath = process.env.LOCALAPPDATA 
    ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Default', 'History')
    : '';

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insertSetting.run('chrome_path', defaultChromePath);
  insertSetting.run('chrome_enabled', 'true');
  insertSetting.run('timeline_enabled', 'true');
  insertSetting.run('expense_webhook_token', randomBytes(24).toString('hex'));

  // 첫 실행 시 오늘 날짜의 샘플 데이터 생성 (체험용)
  seedSampleDataIfEmpty(db);
}

function seedSampleDataIfEmpty(db: Database.Database) {
  const count = db.prepare('SELECT COUNT(*) as count FROM journals').get() as { count: number };
  if (count.count > 0) return;

  const today = '2026-09-06';
  db.prepare(`
    INSERT INTO journals (date, title, content, weather, mood, tags)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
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
  );

  const insertEvent = db.prepare(`
    INSERT INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertEvent.run(
    'evt-1',
    today,
    '2026-09-06T09:15:00',
    'timeline',
    'location',
    '스타벅스 강남역점',
    '도보 이동 후 도착',
    null,
    37.4979,
    127.0276,
    JSON.stringify({ address: '서울시 서초구 강남대로' })
  );

  insertEvent.run(
    'evt-2',
    today,
    '2026-09-06T09:20:00',
    'card',
    'expense',
    '스타벅스 카페라떼',
    '신한카드 결제',
    5000,
    null,
    null,
    JSON.stringify({ category: '카페', payMethod: '신한카드' })
  );

  insertEvent.run(
    'evt-3',
    today,
    '2026-09-06T10:30:00',
    'chrome',
    'browse',
    'Nuxt 4 및 Nuxt UI 공식 문서 검색',
    'https://nuxt.com/docs',
    null,
    null,
    null,
    JSON.stringify({ visitCount: 3, domain: 'nuxt.com' })
  );

  insertEvent.run(
    'evt-4',
    today,
    '2026-09-06T12:30:00',
    'card',
    'meal',
    '을지면옥 평양냉면',
    '현대카드 결제',
    15000,
    37.5665,
    126.9920,
    JSON.stringify({ category: '식사', payMethod: '현대카드' })
  );

  insertEvent.run(
    'evt-5',
    today,
    '2026-09-06T15:00:00',
    'timeline',
    'location',
    '교보문고 강남점',
    '서점 방문 및 도서 구매',
    28000,
    37.5036,
    127.0246,
    JSON.stringify({ address: '서울시 서초구 강남대로 465' })
  );
}

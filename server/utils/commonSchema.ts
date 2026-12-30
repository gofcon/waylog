/**
 * 앱(GTrace)과 똑같이 갖는 테이블. 기준은 docs/common-schema.sql (앱 저장소에도 같은 파일)
 * - 바꿀 때는 세 곳을 함께 고칠 것. 테스트가 열 이름과 타입을 비교함
 * - created_at · updated_at · edited_at · deleted_at · gps_points.timestamp 는 ms 정수이고 코드에서 직접 적음
 */
export const COMMON_TABLES = [
  'timeline_events', 'event_photos', 'gps_points', 'location_cache', 'place_groups', 'place_group_items', 'user_journals'
] as const

/** 새 구조에만 있는 열 (옛 테이블이 남아 있는지 확인용) */
export const COMMON_TABLE_MARKERS: Record<string, string> = {
  timeline_events: 'place_uid',
  event_photos: 'local_uri',
  location_cache: 'base_uid'
}

export const COMMON_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS timeline_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_id TEXT,
  is_shared INTEGER,
  journal_date TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  source TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  custom_title TEXT,
  description TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  lat REAL,
  lng REAL,
  metadata_json TEXT,
  is_hidden INTEGER NOT NULL DEFAULT 0,
  is_applied INTEGER NOT NULL DEFAULT 0,
  node_event_id TEXT,
  node_link_source TEXT,
  place_uid TEXT,
  place_link TEXT,
  external_id TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_events_external ON timeline_events(user_id, external_id);

CREATE TABLE IF NOT EXISTS event_photos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  is_shared INTEGER,
  event_id TEXT REFERENCES timeline_events(id) ON DELETE SET NULL,
  journal_date TEXT NOT NULL,
  local_uri TEXT NOT NULL DEFAULT '',
  file_path TEXT NOT NULL DEFAULT '',
  storage_type TEXT NOT NULL,
  external_path TEXT,
  original_name TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  file_size INTEGER NOT NULL DEFAULT 0,
  lat REAL,
  lng REAL,
  taken_at TEXT,
  caption TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gps_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  device_id TEXT,
  user_device_id TEXT,
  timestamp INTEGER NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy REAL,
  altitude REAL,
  speed REAL,
  battery INTEGER,
  provider TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'tracker',
  tracker_id TEXT,
  username TEXT,
  raw_json TEXT,
  external_id TEXT,
  created_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gps_external ON gps_points(user_id, external_id);

CREATE TABLE IF NOT EXISTS location_cache (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT,
  user_id TEXT NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'own',
  base_uid TEXT,
  coord_key TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  title TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'custom',
  radius INTEGER NOT NULL DEFAULT 30,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  edited_at INTEGER,
  deleted_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_location_cache_uid ON location_cache(user_id, uid);
CREATE UNIQUE INDEX IF NOT EXISTS idx_location_cache_override ON location_cache(user_id, base_uid)
  WHERE base_uid IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS place_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL,
  user_id TEXT NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'own',
  name TEXT NOT NULL,
  edited_at INTEGER NOT NULL,
  deleted_at INTEGER,
  UNIQUE (user_id, uid)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_place_groups_name ON place_groups(user_id, name) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS place_group_items (
  group_id INTEGER NOT NULL REFERENCES place_groups(id) ON DELETE CASCADE,
  location_id INTEGER NOT NULL REFERENCES location_cache(id) ON DELETE CASCADE,
  is_origin INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, location_id)
);

CREATE TABLE IF NOT EXISTS user_journals (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, date)
);

-- 여기부터는 웹에만 있는 색인
CREATE INDEX IF NOT EXISTS idx_events_date_ts ON timeline_events(journal_date, timestamp);
CREATE INDEX IF NOT EXISTS idx_events_timestamp ON timeline_events(timestamp);
CREATE INDEX IF NOT EXISTS idx_events_user ON timeline_events(user_id);
CREATE INDEX IF NOT EXISTS idx_events_device ON timeline_events(device_id);
CREATE INDEX IF NOT EXISTS idx_events_source_date ON timeline_events(source, journal_date);
CREATE INDEX IF NOT EXISTS idx_events_node_link ON timeline_events(node_event_id);
CREATE INDEX IF NOT EXISTS idx_events_place ON timeline_events(place_uid);
CREATE INDEX IF NOT EXISTS idx_event_photos_event ON event_photos(event_id);
CREATE INDEX IF NOT EXISTS idx_event_photos_date ON event_photos(journal_date);
CREATE INDEX IF NOT EXISTS idx_event_photos_external ON event_photos(external_path);
CREATE INDEX IF NOT EXISTS idx_gps_points_user_ts ON gps_points(user_id, timestamp);
CREATE INDEX IF NOT EXISTS idx_gps_points_ts ON gps_points(timestamp);
CREATE INDEX IF NOT EXISTS idx_location_cache_coords ON location_cache(lat, lng);
CREATE INDEX IF NOT EXISTS idx_location_cache_coord_key ON location_cache(coord_key);
CREATE INDEX IF NOT EXISTS idx_location_cache_org ON location_cache(organization_id);
CREATE INDEX IF NOT EXISTS idx_place_group_items_location ON place_group_items(location_id);
`

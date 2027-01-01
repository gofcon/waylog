-- GTrace(앱)와 GDiary(웹)가 똑같이 갖는 테이블. 설명은 docs/plan-place-sync.ko.md 4장
-- 두 프로젝트의 테스트가 실제 DB 의 열 이름과 타입을 이 파일과 비교함. 바꿀 때는 양쪽을 함께 바꿀 것
-- ALTER TABLE 로 추가한 열은 순서, NOT NULL, 기본값, 외래 키가 다를 수 있음

CREATE TABLE timeline_events (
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
  node_event_id TEXT,             -- 연결된 방문
  node_link_source TEXT,          -- auto | manual
  place_uid TEXT,                 -- 이 방문의 장소
  place_link TEXT,                -- auto | manual
  external_id TEXT
);
CREATE UNIQUE INDEX idx_events_external ON timeline_events(user_id, external_id);

CREATE TABLE event_photos (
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

CREATE TABLE gps_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  device_id TEXT,
  user_device_id TEXT,            -- 웹에 등록한 기기. 앱은 NULL
  timestamp INTEGER NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy REAL,
  altitude REAL,
  speed REAL,                     -- km/h
  battery INTEGER,
  provider TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'tracker',
  tracker_id TEXT,                -- OwnTracks 전용. 앱은 NULL
  username TEXT,                  -- OwnTracks 전용. 앱은 NULL
  raw_json TEXT,                  -- 웹이 받은 원본. 앱은 NULL
  external_id TEXT,
  created_at INTEGER
);
CREATE UNIQUE INDEX idx_gps_external ON gps_points(user_id, external_id);

CREATE TABLE location_cache (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT,                       -- 앱과 웹이 함께 쓰는 번호 (UUID). 자동 주소는 NULL
  user_id TEXT NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'own',  -- own = 나만 봄
  base_uid TEXT,                  -- 이름을 고친 원본
  coord_key TEXT NOT NULL,        -- 소수점 5자리. 같은 값이 여러 개일 수 있음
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
CREATE UNIQUE INDEX idx_location_cache_uid ON location_cache(user_id, uid);
CREATE UNIQUE INDEX idx_location_cache_override ON location_cache(user_id, base_uid)
  WHERE base_uid IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE place_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL,
  user_id TEXT NOT NULL,          -- 관리자면 시스템 그룹, 아니면 내 그룹
  organization_id TEXT NOT NULL DEFAULT 'own',  -- own = 나만 봄
  name TEXT NOT NULL,
  edited_at INTEGER NOT NULL,     -- 이름이나 들어 있는 장소가 바뀐 시각
  deleted_at INTEGER,
  UNIQUE (user_id, uid)
);
CREATE UNIQUE INDEX idx_place_groups_name ON place_groups(user_id, name) WHERE deleted_at IS NULL;

CREATE TABLE place_group_items (
  group_id INTEGER NOT NULL REFERENCES place_groups(id) ON DELETE CASCADE,
  location_id INTEGER NOT NULL REFERENCES location_cache(id) ON DELETE CASCADE,
  is_origin INTEGER NOT NULL DEFAULT 0,  -- 이 그룹을 가져오면서 생긴 장소
  PRIMARY KEY (group_id, location_id)
);

CREATE TABLE user_journals (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',         -- 쉼표로 구분
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, date)
);

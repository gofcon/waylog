#!/usr/bin/env node
/**
 * 앱(GTrace)과 구조가 같은 테이블로 바꾸기: 옛 자료를 지우고 새 테이블을 만듦 (한 번만 실행)
 *
 * - 그대로 두는 것: 로그인 · 조직 · 기기, 저장소 연결, 웹훅과 내보내기 키, 설정
 * - 지우는 것: DROP_TABLES 의 테이블과 내용 (방문 · 메시지 · 지출 · GPS · 사진 연결 · 장소와 묶음 · 일기)
 * - 비우는 것: 가져온 파일 기록과 위치 동기화 표시. 다음 동기화에서 저장소의 파일을 처음부터 다시 읽음
 * - R2 저장소의 파일과 폰의 자료는 건드리지 않음
 *
 * 사용법 (--apply 가 없으면 건수만 보여 줌):
 *   node --experimental-strip-types scripts/reset-common-tables.mjs --db file:./copy.db
 *   node --experimental-strip-types scripts/reset-common-tables.mjs --db file:./copy.db --backup ./backup.json --apply
 *   DB 주소를 적지 않으면 TURSO_DATABASE_URL 을 씀 (토큰은 TURSO_AUTH_TOKEN)
 *
 * --apply 에는 --backup 이 꼭 필요함. 모든 테이블의 내용을 그 파일에 먼저 적고, 다시 읽어 건수를 확인한 뒤 지움
 * 백업 파일에는 로그인 정보와 일기가 들어 있으니 저장소에 커밋하지 말 것
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createClient } from '@libsql/client'
import { COMMON_SCHEMA_SQL, COMMON_TABLES } from '../server/utils/commonSchema.ts'

// 참조하는 쪽부터 지움
const DROP_TABLES = [
  'event_photos', 'place_group_items', 'place_groups', 'user_owntracks_places', 'location_cache_groups', 'location_cache',
  'journal_applied_events', 'timeline_events', 'gps_points', 'owntracks_points', 'user_journals', 'journals'
]
const SYNC_SETTING_KEYS = ['owntracks_last_point_id', 'relay_last_synced_at', 'relay_last_synced_kst', 'relay_last_sync_count']
// 중계기는 받은 데까지의 시각을 남겨 새 좌표만 이어 받음. 지우면 중계기에 남은 옛 좌표를 처음부터 모두 가져옴
const KEEP_RELAY_CURSOR_SQL = `INSERT OR IGNORE INTO settings (key, value)
  SELECT 'relay_points_synced_at', value FROM settings WHERE key = 'relay_last_synced_at' AND value != ''`
// 웹에서 지운 메모의 표시. 남겨 두어야 다시 가져올 때 되살아나지 않음
const KEEP_FILE_KIND = 'memos_deleted'
const WEB_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS journal_applied_events (
  user_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  journal_date TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_journal_applied_user_date ON journal_applied_events(user_id, journal_date);
CREATE TABLE IF NOT EXISTS user_owntracks_places (
  user_id TEXT NOT NULL,
  location_id INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, location_id),
  FOREIGN KEY (location_id) REFERENCES location_cache(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_user_owntracks_places_user ON user_owntracks_places(user_id);
`

const args = process.argv.slice(2)
const argValue = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const apply = args.includes('--apply')
const backupPath = argValue('--backup')
const url = argValue('--db') || process.env.TURSO_DATABASE_URL
if (!url || (apply && !backupPath)) {
  console.error('사용법: node --experimental-strip-types scripts/reset-common-tables.mjs [--db <주소>] [--backup <파일> --apply]')
  process.exit(1)
}

const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined, intMode: 'number' })
const all = async (sql, params = []) => (await client.execute({ sql, args: params })).rows
const listTables = async () => (await all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`)).map(r => r.name)
const countOf = async table => Number((await all(`SELECT COUNT(*) as n FROM "${table}"`))[0].n)

const tables = await listTables()
console.log(`대상: ${url.startsWith('file:') ? url : new URL(url.replace(/^libsql:/, 'https:')).host}${apply ? '' : ' (확인만)'}`)

const locationCols = (await all('PRAGMA table_info(location_cache)')).map(c => c.name)
if (locationCols.includes('base_uid')) {
  console.log('이미 새 구조입니다. 지우지 않고 끝냅니다.')
  process.exit(0)
}

console.log('\n지우고 새로 만드는 테이블')
for (const table of DROP_TABLES.filter(t => tables.includes(t))) console.log(`  ${table}: ${await countOf(table)}`)
if (tables.includes('user_storage_files')) {
  const [row] = await all('SELECT COUNT(*) as n FROM user_storage_files WHERE kind != ?', [KEEP_FILE_KIND])
  console.log(`비우는 것\n  user_storage_files (가져온 파일 기록): ${row.n}`)
}
const kept = tables.filter(t => !DROP_TABLES.includes(t) && t !== 'user_storage_files')
console.log('그대로 두는 테이블')
const keptCounts = new Map()
for (const table of kept) {
  keptCounts.set(table, await countOf(table))
  console.log(`  ${table}: ${keptCounts.get(table)}`)
}
if (!apply) process.exit(0)

// 1. 백업하고 다시 읽어 건수 확인
const backup = { createdAt: new Date().toISOString(), schema: await all('SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL'), tables: {} }
const PAGE = 1000
for (const table of tables) {
  const rows = []
  for (let offset = 0; ; offset += PAGE) {
    const page = await all(`SELECT * FROM "${table}" LIMIT ${PAGE} OFFSET ${offset}`)
    rows.push(...page.map(r => ({ ...r })))
    if (page.length < PAGE) break
  }
  backup.tables[table] = rows
}
writeFileSync(backupPath, JSON.stringify(backup), { flag: 'wx' })
const saved = JSON.parse(readFileSync(backupPath, 'utf8'))
for (const table of tables) {
  const count = await countOf(table)
  if (saved.tables[table]?.length !== count) {
    console.error(`백업한 ${table} 의 건수가 다릅니다. 지우지 않고 멈춥니다.`)
    process.exit(1)
  }
}
console.log(`\n백업 완료: ${backupPath}`)

// 2. 지우고 새로 만들기 (한 번에. 중간에 실패하면 모두 되돌아감)
const splitSql = sql => sql.replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)
await client.batch([
  ...DROP_TABLES.map(table => `DROP TABLE IF EXISTS ${table}`),
  ...splitSql(COMMON_SCHEMA_SQL),
  ...splitSql(WEB_TABLES_SQL),
  ...(tables.includes('user_storage_files') ? [{ sql: 'DELETE FROM user_storage_files WHERE kind != ?', args: [KEEP_FILE_KIND] }] : []),
  KEEP_RELAY_CURSOR_SQL,
  { sql: `DELETE FROM settings WHERE key IN (${SYNC_SETTING_KEYS.map(() => '?').join(', ')})`, args: SYNC_SETTING_KEYS }
], 'write')

// 3. 확인
for (const table of COMMON_TABLES) {
  if (await countOf(table) !== 0) throw new Error(`${table} 이 비어 있지 않습니다.`)
}
for (const [table, count] of keptCounts) {
  if (table !== 'settings' && await countOf(table) !== count) throw new Error(`${table} 의 건수가 달라졌습니다.`)
}
console.log('새 테이블을 만들었습니다. 남기기로 한 테이블의 건수도 그대로입니다.')

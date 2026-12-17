#!/usr/bin/env node
/**
 * 일기 사용자별 분리 정리 마이그레이션 (수동 실행, 여러 번 실행해도 안전)
 *
 * 앱 코드는 이 스크립트 없이도 동작한다 (레거시 journals 본문은 레거시 소유자에게만 보이도록 호환 처리).
 * 이 스크립트는 레거시 데이터를 새 구조로 미리 옮겨 호환 경로를 쓰지 않게 만드는 정리 작업이다.
 *
 *  1. journals(날짜 단위) 의 본문 있는 일기 → user_journals(레거시 소유자) 로 복사 (이미 있으면 건너뜀)
 *  2. timeline_events.is_applied = 1 → journal_applied_events(기록 소유자, 없으면 레거시 소유자)
 *  3. timeline_events.user_id NULL → 등록 기기 소유자, 기기가 없거나 미등록이면 레거시 소유자
 *  4. event_photos.user_id NULL → 연결된 기록의 소유자
 *
 * 레거시 소유자 = admin_yn = 'Y' 인 최초 가입자, 없으면 최초 가입자 (server/utils/journalStore.ts 와 동일)
 * 레거시 journals 행은 timeline_events FK 대상이므로 지우지 않고 그대로 둔다 (백업 역할).
 *
 * 사용법 (기본은 변경 없이 건수만 출력하는 dry-run):
 *   node scripts/migrate-journals-per-user.mjs --db file:./data/lifelog.db
 *   node scripts/migrate-journals-per-user.mjs --db file:./data/lifelog.db --apply
 *   TURSO_AUTH_TOKEN=... node scripts/migrate-journals-per-user.mjs --db libsql://<db>.turso.io --apply
 *
 * 운영 DB 적용 전 반드시 백업할 것: turso db shell <db> .dump > backup.sql
 */
import { createClient } from '@libsql/client'

const args = process.argv.slice(2)
const argValue = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const dbUrl = argValue('--db')
const apply = args.includes('--apply')

if (!dbUrl) {
  console.error('사용법: node scripts/migrate-journals-per-user.mjs --db <file:경로 | libsql://URL> [--apply]')
  process.exit(1)
}

const client = createClient({
  url: dbUrl,
  authToken: process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN || undefined
})

const scalar = async (sql, params = []) => {
  const rs = await client.execute({ sql, args: params })
  const row = rs.rows[0]
  return row ? Object.values(row)[0] : null
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS user_journals (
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
  )`,
  `CREATE TABLE IF NOT EXISTS journal_applied_events (
    user_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    journal_date TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, event_id)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_journal_applied_user_date ON journal_applied_events(user_id, journal_date)'
]

const HAS_LEGACY_BODY = `(LENGTH(TRIM(COALESCE(j.content, ''))) > 0 OR LENGTH(TRIM(COALESCE(j.title, ''))) > 0)`

// 기기 → 소유자 매칭 (device_id 또는 tracker_id, 대소문자 무시)
const DEVICE_OWNER_SQL = alias => `(
  SELECT d.user_id FROM user_devices d
  WHERE d.user_id IS NOT NULL AND (d.device_id = ${alias}.device_id OR LOWER(d.tracker_id) = LOWER(${alias}.device_id))
  LIMIT 1
)`

async function main() {
  const legacyOwner = await scalar(
    `SELECT id FROM user
     ORDER BY CASE WHEN UPPER(COALESCE(admin_yn, 'N')) = 'Y' THEN 0 ELSE 1 END, createdAt ASC
     LIMIT 1`
  )
  if (!legacyOwner) {
    console.error('사용자가 없어 레거시 소유자를 정할 수 없습니다. 중단합니다.')
    process.exit(1)
  }

  // 앱 스키마 초기화가 아직 돌지 않은 DB 대비: 필요한 열이 없으면 추가 (NULL 허용, 데이터 변경 없음)
  const photoCols = new Set((await client.execute('PRAGMA table_info(event_photos)')).rows.map(r => r.name))
  const missingPhotoCols = ['user_id', 'is_shared'].filter(c => !photoCols.has(c))
  if (apply) {
    for (const sql of SCHEMA) await client.execute(sql)
    for (const col of missingPhotoCols) {
      await client.execute(`ALTER TABLE event_photos ADD COLUMN ${col} ${col === 'user_id' ? 'TEXT' : 'INTEGER'} DEFAULT NULL`)
    }
  }
  const hasNewTables = apply || Number(await scalar(
    `SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('user_journals', 'journal_applied_events')`
  )) === 2

  const counts = {
    journalsToCopy: Number(await scalar(
      hasNewTables
        ? `SELECT COUNT(*) FROM journals j WHERE ${HAS_LEGACY_BODY}
             AND NOT EXISTS (SELECT 1 FROM user_journals uj WHERE uj.user_id = ? AND uj.date = j.date)`
        : `SELECT COUNT(*) FROM journals j WHERE ${HAS_LEGACY_BODY}`,
      hasNewTables ? [legacyOwner] : []
    )),
    eventsWithoutOwner: Number(await scalar('SELECT COUNT(*) FROM timeline_events WHERE user_id IS NULL OR TRIM(user_id) = \'\'')),
    appliedEvents: Number(await scalar('SELECT COUNT(*) FROM timeline_events WHERE is_applied = 1')),
    photosWithoutOwner: Number(await scalar(
      missingPhotoCols.includes('user_id') && !apply
        ? 'SELECT COUNT(*) FROM event_photos'
        : 'SELECT COUNT(*) FROM event_photos WHERE user_id IS NULL'
    ))
  }

  console.log(`대상 DB: ${dbUrl.replace(/\?.*$/, '')}`)
  console.log(`레거시 소유자: ${legacyOwner}`)
  console.log(`- user_journals 로 복사할 레거시 일기: ${counts.journalsToCopy}건`)
  console.log(`- 소유자 없는 기록(timeline_events.user_id NULL): ${counts.eventsWithoutOwner}건`)
  console.log(`- 반영 상태(is_applied = 1) 기록: ${counts.appliedEvents}건 → journal_applied_events`)
  console.log(`- 소유자 없는 사진(event_photos.user_id NULL): ${counts.photosWithoutOwner}건`)

  if (!apply) {
    console.log('\n[dry-run] 변경하지 않았습니다. 적용하려면 --apply 를 붙이세요 (운영 DB는 백업 먼저).')
    return
  }

  await client.batch([
    // 1. 레거시 일기 → user_journals
    {
      sql: `INSERT OR IGNORE INTO user_journals (user_id, date, title, content, weather, mood, tags, created_at, updated_at)
            SELECT ?, j.date, COALESCE(j.title, ''), COALESCE(j.content, ''), COALESCE(j.weather, 'sunny'),
                   COALESCE(j.mood, 'good'), COALESCE(j.tags, ''), j.created_at, j.updated_at
            FROM journals j WHERE ${HAS_LEGACY_BODY}`,
      args: [legacyOwner]
    },
    // 2. 기록 소유자 백필 (기기 소유자 우선, 없으면 레거시 소유자)
    {
      sql: `UPDATE timeline_events
            SET user_id = COALESCE(${DEVICE_OWNER_SQL('timeline_events')}, ?)
            WHERE user_id IS NULL OR TRIM(user_id) = ''`,
      args: [legacyOwner]
    },
    // 3. 반영 상태 → 기록 소유자 기준 journal_applied_events
    {
      sql: `INSERT OR IGNORE INTO journal_applied_events (user_id, event_id, journal_date)
            SELECT COALESCE(NULLIF(TRIM(user_id), ''), ?), id, journal_date FROM timeline_events WHERE is_applied = 1`,
      args: [legacyOwner]
    },
    // 4. 사진 소유자 백필 (연결된 기록 소유자)
    {
      sql: `UPDATE event_photos
            SET user_id = COALESCE((SELECT e.user_id FROM timeline_events e WHERE e.id = event_photos.event_id), ?)
            WHERE user_id IS NULL`,
      args: [legacyOwner]
    }
  ], 'write')

  const after = {
    userJournals: await scalar('SELECT COUNT(*) FROM user_journals WHERE user_id = ?', [legacyOwner]),
    eventsWithoutOwner: await scalar('SELECT COUNT(*) FROM timeline_events WHERE user_id IS NULL OR TRIM(user_id) = \'\''),
    appliedRows: await scalar('SELECT COUNT(*) FROM journal_applied_events'),
    photosWithoutOwner: await scalar('SELECT COUNT(*) FROM event_photos WHERE user_id IS NULL')
  }
  console.log('\n[적용 완료]')
  console.log(`- 레거시 소유자의 user_journals: ${after.userJournals}건`)
  console.log(`- 남은 소유자 없는 기록: ${after.eventsWithoutOwner}건`)
  console.log(`- journal_applied_events: ${after.appliedRows}건`)
  console.log(`- 남은 소유자 없는 사진: ${after.photosWithoutOwner}건`)
}

main()
  .catch((err) => {
    console.error('마이그레이션 실패:', err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(() => client.close())

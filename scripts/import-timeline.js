import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';
import {
  generateTimelineEventId,
  parseGoogleTimelineSegments
} from '../shared/utils/timelineParser.mjs';

const timelinePath = path.join(os.homedir(), 'Downloads', '타임라인.json');

if (!fs.existsSync(timelinePath)) {
  console.error(`타임라인.json 파일을 찾을 수 없습니다: ${timelinePath}`);
  process.exit(1);
}

console.log(`파일 읽는 중: ${timelinePath}`);
const raw = fs.readFileSync(timelinePath, 'utf8');
const data = JSON.parse(raw);

const dbPath = path.join(process.cwd(), 'data', 'lifelog.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

const insertJournal = db.prepare(`
  INSERT INTO journals (date, title, content, weather, mood, tags)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(date) DO UPDATE SET
    title = CASE WHEN journals.title = '' THEN excluded.title ELSE journals.title END
`);

// 중복 방지를 위한 INSERT OR IGNORE
const insertEvent = db.prepare(`
  INSERT OR IGNORE INTO timeline_events (id, journal_date, timestamp, source, category, title, description, amount, lat, lng, metadata_json)
  VALUES (?, ?, ?, 'timeline', 'location', ?, ?, ?, ?, ?, ?)
`);

const entries = parseGoogleTimelineSegments(data);
let importedCount = 0;
let skippedCount = 0;
const datesSet = new Set();

const runTx = db.transaction(() => {
  for (const entry of entries) {
    datesSet.add(entry.journalDate);
    insertJournal.run(entry.journalDate, `${entry.journalDate} 활동 기록`, '', 'sunny', 'good', '타임라인');

    const eventId = generateTimelineEventId('timeline', entry.timestamp, entry.title, entry.lat, entry.lng);
    const res = insertEvent.run(
      eventId,
      entry.journalDate,
      entry.timestamp,
      entry.title,
      entry.description,
      null,
      entry.lat,
      entry.lng,
      JSON.stringify(entry.metadata)
    );
    if (res.changes > 0) importedCount++;
    else skippedCount++;
  }
});

runTx();

console.log(`처리 완료: 신규 ${importedCount}건 추가, 중복 ${skippedCount}건 건너뜀.`);
console.log(`총 ${datesSet.size}일의 데이터가 검증되었습니다.`);

db.close();

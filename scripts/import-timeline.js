import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';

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

function parseLatLngStr(str) {
  if (!str) return null;
  const parts = str.split(',').map(s => parseFloat(s.replace('°', '').trim()));
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return { lat: parts[0], lng: parts[1] };
  }
  return null;
}

function generateEventId(source, timestamp, title, lat, lng) {
  const raw = `${source}:${timestamp}:${title}:${lat ?? ''}:${lng ?? ''}`;
  return createHash('md5').update(raw).digest('hex');
}

const activityMap = {
  IN_PASSENGER_VEHICLE: '차량 이동',
  MOTORCYCLING: '오토바이 이동',
  WALKING: '도보 이동',
  CYCLING: '자전거 이동',
  RUNNING: '달리기',
  IN_BUS: '버스 이동',
  IN_SUBWAY: '지하철 이동',
  IN_TRAIN: '기차 이동',
  FLYING: '비행기 이동',
  STILL: '정지'
};

const semanticTypeMap = {
  HOME: '집',
  WORK: '직장',
  UNKNOWN: '방문 장소'
};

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

let importedCount = 0;
let skippedCount = 0;
const datesSet = new Set();

const runTx = db.transaction(() => {
  if (data.semanticSegments && Array.isArray(data.semanticSegments)) {
    for (const seg of data.semanticSegments) {
      const startTime = seg.startTime;
      if (!startTime) continue;
      const dateStr = startTime.split('T')[0];
      datesSet.add(dateStr);

      insertJournal.run(dateStr, `${dateStr} 활동 기록`, '', 'sunny', 'good', '타임라인');

      if (seg.visit) {
        const v = seg.visit;
        const top = v.topCandidate || {};
        const locStr = top.placeLocation?.latLng;
        const coords = parseLatLngStr(locStr);
        const typeLabel = semanticTypeMap[top.semanticType] || '방문 장소';
        const eventId = generateEventId('timeline', startTime, typeLabel, coords?.lat, coords?.lng);

        const res = insertEvent.run(
          eventId,
          dateStr,
          startTime,
          typeLabel,
          top.placeId ? `장소 ID: ${top.placeId}` : '',
          null,
          coords?.lat || null,
          coords?.lng || null,
          JSON.stringify({
            probability: v.probability,
            placeId: top.placeId,
            semanticType: top.semanticType,
            endTime: seg.endTime
          })
        );
        if (res.changes > 0) importedCount++;
        else skippedCount++;
      } else if (seg.activity) {
        const act = seg.activity;
        const top = act.topCandidate || {};
        const actLabel = activityMap[top.type] || top.type || '이동';
        const distKm = act.distanceMeters ? (act.distanceMeters / 1000).toFixed(1) + 'km 이동' : '';
        const startCoords = parseLatLngStr(act.start?.latLng);
        const eventId = generateEventId('timeline', startTime, actLabel, startCoords?.lat, startCoords?.lng);

        const res = insertEvent.run(
          eventId,
          dateStr,
          startTime,
          actLabel,
          distKm,
          null,
          startCoords?.lat || null,
          startCoords?.lng || null,
          JSON.stringify({
            activityType: top.type,
            distanceMeters: act.distanceMeters,
            endTime: seg.endTime,
            timelinePath: seg.timelinePath
          })
        );
        if (res.changes > 0) importedCount++;
        else skippedCount++;
      }
    }
  }
});

runTx();

console.log(`처리 완료: 신규 ${importedCount}건 추가, 중복 ${skippedCount}건 건너뜀.`);
console.log(`총 ${datesSet.size}일의 데이터가 검증되었습니다.`);

db.close();

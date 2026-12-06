import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';

import {
  AUTO_REFLECTED_SECTION_HEADER,
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  removeEventsFromJournalContent
} from '../server/utils/journalSync.ts';
import { refineTimelineEvents } from '../server/utils/timelineRefiner.ts';
import { buildZipBuffer } from '../server/utils/zipBuilder.ts';
import {
  extractTimeHHmm,
  formatKstKorean,
  getTodayKst,
  isValidDateStr,
  toKstLocalIso,
  toKstTime
} from '../shared/utils/date.ts';
import {
  generateTimelineEventId,
  parseGoogleTimelineSegments,
  parseLatLngStr
} from '../shared/utils/timelineParser.mjs';

test('date utils convert UTC timestamps to KST accurately', () => {
  assert.equal(isValidDateStr('2026-12-07'), true);
  assert.equal(isValidDateStr('2026-12-7'), false);
  assert.match(getTodayKst(), /^\d{4}-\d{2}-\d{2}$/);

  const kst = toKstTime('2026-12-06T15:30:00.000Z');
  assert.equal(kst.dateStr, '2026-12-07');
  assert.equal(kst.localIso, '2026-12-07T00:30:00');
  assert.equal(toKstLocalIso(Date.parse('2026-12-06T15:30:00.000Z')), '2026-12-07T00:30:00');
  assert.equal(extractTimeHHmm('2026-12-07T09:45:00'), '09:45');
  assert.ok(formatKstKorean('2026-12-06T15:30:00.000Z').includes('00:30:00'));
});

test('timelineParser parses visits and activities consistently', () => {
  assert.deepEqual(parseLatLngStr('37.5665°, 126.9780°'), { lat: 37.5665, lng: 126.978 });
  assert.equal(parseLatLngStr('invalid'), null);

  const entries = parseGoogleTimelineSegments({
    semanticSegments: [
      {
        startTime: '2026-12-07T09:00:00+09:00',
        endTime: '2026-12-07T10:00:00+09:00',
        visit: {
          probability: 0.95,
          topCandidate: {
            semanticType: 'HOME',
            placeId: 'p-home',
            placeLocation: { latLng: '37.5, 127.0' }
          }
        }
      },
      {
        startTime: '2026-12-07T10:00:00+09:00',
        endTime: '2026-12-07T10:25:00+09:00',
        activity: {
          distanceMeters: 5400,
          start: { latLng: '37.5, 127.0' },
          topCandidate: { type: 'IN_PASSENGER_VEHICLE' }
        }
      }
    ]
  });

  assert.equal(entries.length, 2);
  assert.equal(entries[0].kind, 'visit');
  assert.equal(entries[0].title, '집');
  assert.equal(entries[1].kind, 'activity');
  assert.equal(entries[1].title, '차량 이동');
  assert.equal(entries[1].description, '5.4km 이동');
  assert.equal(
    generateTimelineEventId('timeline', entries[0].timestamp, entries[0].title, entries[0].lat, entries[0].lng).length,
    32
  );
});

test('journalSync preserves user-written prose while removing auto-reflected lines', () => {
  const initial = [
    '## 오늘의 메모',
    '- 아침에 집에서 커피를 내렸다.',
    '- 스타벅스 강남역점에서 책을 읽었다.',
    '',
    AUTO_REFLECTED_SECTION_HEADER,
    '- **[09:15]** 📍 **스타벅스 강남역점** (서초구) <!-- id:evt-1 -->',
    '- **[12:00]** 📍 **집** (강남구) <!-- id:evt-2 -->'
  ].join('\n');

  const cleaned = removeEventsFromJournalContent(initial, [
    { id: 'evt-1', timestamp: '2026-12-07T09:15:00', title: '스타벅스 강남역점' },
    { id: 'evt-2', timestamp: '2026-12-07T12:00:00', title: '집' }
  ]);

  assert.ok(cleaned.includes('- 아침에 집에서 커피를 내렸다.'));
  assert.ok(cleaned.includes('- 스타벅스 강남역점에서 책을 읽었다.'));
  assert.ok(!cleaned.includes('evt-1'));
  assert.ok(!cleaned.includes('evt-2'));
  assert.ok(!cleaned.includes(AUTO_REFLECTED_SECTION_HEADER));

  const addedLine = formatJournalEventLine({
    id: 'evt-3',
    timestamp: '2026-12-07T18:00:00',
    source: 'owntracks',
    category: 'location',
    title: '교보문고',
    description: '강남대로'
  });
  const appended = appendEventLinesToJournalContent(cleaned, addedLine);
  assert.ok(appended.includes(AUTO_REFLECTED_SECTION_HEADER));
  assert.ok(appended.includes('<!-- id:evt-3 -->'));
});

test('timelineRefiner deduplicates identical nodes and absorbs path breadcrumbs', () => {
  const rows = [
    {
      id: 'v1',
      journal_date: '2026-12-07',
      timestamp: '2026-12-07T09:00:00',
      source: 'owntracks',
      category: 'location',
      title: '카페',
      lat: 37.5,
      lng: 127.0,
      is_hidden: 0,
      is_applied: 1,
      metadata_json: JSON.stringify({ semanticType: 'VISIT', endTime: '2026-12-07T10:00:00' })
    },
    {
      id: 'v1-dup',
      journal_date: '2026-12-07',
      timestamp: '2026-12-07T09:00:00',
      source: 'owntracks',
      category: 'location',
      title: '카페',
      lat: 37.5,
      lng: 127.0,
      is_hidden: 0,
      is_applied: 1,
      metadata_json: JSON.stringify({ semanticType: 'VISIT', endTime: '2026-12-07T10:00:00' })
    },
    {
      id: 'p1',
      journal_date: '2026-12-07',
      timestamp: '2026-12-07T09:30:00',
      source: 'timeline',
      category: 'location',
      title: '경로점',
      lat: 37.5001,
      lng: 127.0001,
      is_hidden: 0,
      metadata_json: JSON.stringify({ pathCount: 5 })
    }
  ];

  const refined = refineTimelineEvents(rows);
  assert.equal(refined.length, 1);
  assert.equal(refined[0].id, 'v1');
  assert.equal(refined[0].duration_minutes, 60);
  assert.equal(refined[0].isIncludedInJournal, true);
});

test('zipBuilder creates valid PKZIP archive with UTF-8 markdown contents', () => {
  const sampleMd = '---\ndate: "2026-12-07"\ntitle: "Waylog 테스트"\n---\n\n오늘의 기록\n';
  const zip = buildZipBuffer([
    { filename: '2026-12-07.md', content: sampleMd },
    { filename: '2026-12-06.md', content: '# 어제\n' }
  ]);

  // Verify PKZIP local header signature & EOCD signature
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const eocdOffset = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 2);

  // Extract first entry payload and verify roundtrip
  const nameLen = zip.readUInt16LE(26);
  const compressedSize = zip.readUInt32LE(18);
  const name = zip.subarray(30, 30 + nameLen).toString('utf8');
  assert.equal(name, '2026-12-07.md');
  const compressed = zip.subarray(30 + nameLen, 30 + nameLen + compressedSize);
  assert.equal(inflateRawSync(compressed).toString('utf8'), sampleMd);
});

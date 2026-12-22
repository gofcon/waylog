import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateRawSync } from 'node:zlib'

import {
  AUTO_REFLECTED_SECTION_HEADER,
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  nestLinkedEventLines,
  removeEventsFromJournalContent,
  stripLocationAddresses
} from '../server/utils/journalSync.ts'
import { refineTimelineEvents } from '../server/utils/timelineRefiner.ts'
import { buildZipBuffer } from '../server/utils/zipBuilder.ts'
import {
  DEFAULT_LOCATION_RADIUS_METERS,
  findRadiusDuplicate,
  formatCoordKey,
  groupLocationsByRadius,
  isExactDuplicateLocation,
  isSystemLocationCandidate,
  normalizeLocationRadius,
  selectBestSavedLocation
} from '../server/utils/locationMatcher.ts'
import { parseExpensePayload } from '../server/utils/expenseParser.ts'
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from '../server/utils/exifParser.ts'
import { matchPhotoToEvent } from '../server/utils/photoMatcher.ts'
import { isPathInsideRoots, parsePhotoLibraryPaths } from '../server/utils/photoFolderScanner.ts'
import { getS3ObjectReadUrl, presignS3Url } from '../server/utils/s3Client.ts'
import {
  classifyWhatsAppText,
  extractWhatsAppMessages,
  parseWhatsAppAllowedNumbers,
  parseWhatsAppUserMap,
  verifyWhatsAppSignature
} from '../server/utils/whatsappParser.ts'
import {
  buildOwnTracksConfigPayload,
  buildOwnTracksDeepLink,
  buildOwnTracksWaypoints,
  generateAutoDeviceCredentials,
  MAX_OWNTRACKS_WAYPOINTS
} from '../shared/utils/owntracksConfig.ts'
import { createHmac } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { detectAiOrigin, detectAiService } from '../shared/utils/aiService.ts'
import { aiPreviewText, parseAiConversation } from '../shared/utils/aiConversation.ts'
import { aiEventCondition } from '../server/utils/aiEvents.ts'
import { chunkAiExportRecords, parseAiExportJson, toAiExportRecords } from '../shared/utils/aiExport.ts'
import { readZipTextEntries } from '../shared/utils/zipReader.ts'
import { isTestNotification, parsePendingSources, resolveSyncWebhookSources } from '../server/utils/syncWebhookSources.ts'
import { PUBLIC_API_ROUTES } from '../shared/utils/publicApiRoutes.ts'
import { canModifyEvent, canModifyPhoto, eventScopeCondition } from '../server/utils/dataScopeRules.ts'
import { DatabaseSync } from 'node:sqlite'
import { isEventVisibleInJournal } from '../server/utils/journalVisibility.ts'
import { matchItemToNode, nodeNameKeys } from '../server/utils/nodeLinkMatcher.ts'
import { parsePlaceTag } from '../shared/utils/placeTag.ts'
import { cleanGpsPoints, clusterGpsSegments, removeGpsSpikes } from '../server/utils/gpsSegments.ts'
import { parseStoredGpsEvent, planGpsEventChanges } from '../server/utils/gpsReconcile.ts'
import { extractPointIdentity, findMatchingDevice, resolvePointOwner } from '../server/utils/gpsDeviceMatch.ts'
import { generateDeviceIngestToken, looksLikeDeviceToken } from '../server/utils/deviceToken.ts'
import { resolveRelayTarget } from '../server/utils/relayTarget.ts'
import { parseGoogleMapsUrl, parsePlacesFile } from '../server/utils/placeImportParser.ts'
import { API_ERROR_CODES, getApiErrorData } from '../shared/utils/apiErrors.ts'
import {
  createEventSchema,
  eventIdsBodySchema,
  updateEventLocationSchema,
  updateEventSchema
} from '../shared/schemas/events.ts'
import {
  applyViewerAppliedState,
  getJournal,
  listJournals,
  markEventsApplied,
  resolveJournalOwner,
  saveJournal,
  unmarkEventsApplied,
  updateJournalContent
} from '../server/utils/journalStore.ts'
import { extractExifFromJpegBytes } from '../shared/utils/exifParser.ts'
import {
  extractTimeHHmm,
  formatKstKorean,
  getTodayKst,
  isValidDateStr,
  toKstLocalIso,
  toKstTime
} from '../shared/utils/date.ts'
import {
  generateTimelineEventId,
  parseGoogleTimelineSegments,
  parseLatLngStr,
  summarizeTimelineEntries
} from '../shared/utils/timelineParser.mjs'

test('date utils convert UTC timestamps to KST accurately', () => {
  assert.equal(isValidDateStr('2026-12-07'), true)
  assert.equal(isValidDateStr('2026-12-7'), false)
  assert.match(getTodayKst(), /^\d{4}-\d{2}-\d{2}$/)

  const kst = toKstTime('2026-12-06T15:30:00.000Z')
  assert.equal(kst.dateStr, '2026-12-07')
  assert.equal(kst.localIso, '2026-12-07T00:30:00')
  assert.equal(toKstLocalIso(Date.parse('2026-12-06T15:30:00.000Z')), '2026-12-07T00:30:00')
  assert.equal(extractTimeHHmm('2026-12-07T09:45:00'), '09:45')
  assert.ok(formatKstKorean('2026-12-06T15:30:00.000Z').includes('00:30:00'))
})

test('timelineParser parses visits and activities consistently', () => {
  assert.deepEqual(parseLatLngStr('37.5665°, 126.9780°'), { lat: 37.5665, lng: 126.978 })
  assert.equal(parseLatLngStr('invalid'), null)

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
  })

  assert.equal(entries.length, 2)
  assert.equal(entries[0].kind, 'visit')
  assert.equal(entries[0].title, '집')
  assert.equal(entries[1].kind, 'activity')
  assert.equal(entries[1].title, '차량 이동')
  assert.equal(entries[1].description, '5.4km 이동')
  assert.equal(
    generateTimelineEventId('timeline', entries[0].timestamp, entries[0].title, entries[0].lat, entries[0].lng).length,
    32
  )
})

test('timelineParser supports geo: strings, Takeout E7 timelineObjects, Records.json, and date ranges', () => {
  assert.deepEqual(parseLatLngStr('geo:37.5665,126.9780'), { lat: 37.5665, lng: 126.978 })
  assert.deepEqual(parseLatLngStr({ latitudeE7: 375665000, longitudeE7: 1269780000 }), { lat: 37.5665, lng: 126.978 })

  // Takeout Semantic Location History (timelineObjects + E7)
  const takeoutEntries = parseGoogleTimelineSegments({
    timelineObjects: [
      {
        placeVisit: {
          location: {
            latitudeE7: 374979000,
            longitudeE7: 1270276000,
            name: '강남역',
            address: '서울특별시 강남구',
            placeId: 'p-gn'
          },
          duration: {
            startTimestamp: '2026-12-06T16:00:00.000Z', // KST 2026-12-07 01:00
            endTimestamp: '2026-12-06T17:00:00.000Z'
          }
        }
      },
      {
        activitySegment: {
          startLocation: { latitudeE7: 374979000, longitudeE7: 1270276000 },
          duration: {
            startTimestamp: '2026-12-08T01:00:00.000Z', // KST 2026-12-08 10:00
            endTimestamp: '2026-12-08T01:30:00.000Z'
          },
          activityType: 'WALKING',
          distance: 1250
        }
      }
    ]
  })

  assert.equal(takeoutEntries.length, 2)
  assert.equal(takeoutEntries[0].journalDate, '2026-12-07')
  assert.equal(takeoutEntries[0].title, '강남역')
  assert.equal(takeoutEntries[0].lat, 37.4979)
  assert.equal(takeoutEntries[1].journalDate, '2026-12-08')
  assert.equal(takeoutEntries[1].title, '도보 이동')
  assert.equal(takeoutEntries[1].description, '1.3km 이동')

  // 기간 필터링 및 요약
  const filtered = parseGoogleTimelineSegments(
    {
      semanticSegments: [
        {
          startTime: '2026-12-01T09:00:00+09:00',
          visit: { topCandidate: { placeLocation: 'geo:37.5,127.0' } }
        },
        {
          startTime: '2026-12-10T09:00:00+09:00',
          visit: { topCandidate: { placeLocation: 'geo:37.51,127.01', semanticType: 'INFERRED_WORK' } }
        }
      ]
    },
    { fromDate: '2026-12-05', toDate: '2026-12-12' }
  )
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].title, '직장')
  assert.equal(filtered[0].lat, 37.51)

  const summary = summarizeTimelineEntries(takeoutEntries)
  assert.equal(summary.totalCount, 2)
  assert.equal(summary.visitCount, 1)
  assert.equal(summary.activityCount, 1)
  assert.equal(summary.minDate, '2026-12-07')
  assert.equal(summary.maxDate, '2026-12-08')
})

test('journalSync preserves user-written prose while removing auto-reflected lines', () => {
  const initial = [
    '## 오늘의 메모',
    '- 아침에 집에서 커피를 내렸다.',
    '- 스타벅스 강남역점에서 책을 읽었다.',
    '',
    AUTO_REFLECTED_SECTION_HEADER,
    '- **[09:15]** 📍 **스타벅스 강남역점** (서초구) <!-- id:evt-1 -->',
    '- **[12:00]** 📍 **집** (강남구) <!-- id:evt-2 -->'
  ].join('\n')

  const cleaned = removeEventsFromJournalContent(initial, [
    { id: 'evt-1', timestamp: '2026-12-07T09:15:00', title: '스타벅스 강남역점' },
    { id: 'evt-2', timestamp: '2026-12-07T12:00:00', title: '집' }
  ])

  assert.ok(cleaned.includes('- 아침에 집에서 커피를 내렸다.'))
  assert.ok(cleaned.includes('- 스타벅스 강남역점에서 책을 읽었다.'))
  assert.ok(!cleaned.includes('evt-1'))
  assert.ok(!cleaned.includes('evt-2'))
  assert.ok(!cleaned.includes(AUTO_REFLECTED_SECTION_HEADER))

  const addedLine = formatJournalEventLine({
    id: 'evt-3',
    timestamp: '2026-12-07T18:00:00',
    source: 'owntracks',
    category: 'location',
    title: '교보문고',
    description: '강남대로'
  })
  const appended = appendEventLinesToJournalContent(cleaned, addedLine)
  assert.ok(appended.includes(AUTO_REFLECTED_SECTION_HEADER))
  assert.ok(appended.includes('<!-- id:evt-3 -->'))
  // 장소 줄에는 상세 주소를 넣지 않음
  assert.equal(addedLine, '- **[18:00]** 📍 **교보문고** <!-- id:evt-3 -->\n')
  // 예전 형식(주소 포함) 자동 반영 줄은 주소만 빠지고, 사용자 문장은 그대로
  const legacy = '- 강남(역삼동)에서 점심\n- **[09:15]** 📍 **스타벅스 강남역점** (서울 강남구 테헤란로 1) <!-- id:evt-1 -->\n  - **[09:30]** 💳 **커피** (5,800원) <!-- id:c1 -->'
  assert.equal(
    stripLocationAddresses(legacy),
    '- 강남(역삼동)에서 점심\n- **[09:15]** 📍 **스타벅스 강남역점** <!-- id:evt-1 -->\n  - **[09:30]** 💳 **커피** (5,800원) <!-- id:c1 -->'
  )
})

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
  ]

  const refined = refineTimelineEvents(rows)
  assert.equal(refined.length, 1)
  assert.equal(refined[0].id, 'v1')
  assert.equal(refined[0].duration_minutes, 60)
  assert.equal(refined[0].isIncludedInJournal, true)
})

test('timelineRefiner filters GPS-bounce/wrapping activities while keeping genuine transit and merging drift visits', () => {
  const rows = [
    // Dec 12-style home visit + overnight round-trip GPS bounce + GPS-drift duplicate home visit
    {
      id: 'home-1',
      journal_date: '2026-12-12',
      timestamp: '2026-12-12T01:08:45',
      source: 'owntracks',
      category: 'location',
      title: '새솔동 일대',
      lat: 37.2725767,
      lng: 126.8282051,
      user_id: 'user-a',
      is_hidden: 0,
      is_applied: 0,
      metadata_json: JSON.stringify({ semanticType: 'VISIT', durationMinutes: 1 })
    },
    {
      id: 'act-bounce',
      journal_date: '2026-12-12',
      timestamp: '2026-12-12T01:08:45',
      source: 'owntracks',
      category: 'location',
      title: '차량 이동',
      lat: 37.2725767,
      lng: 126.8282051,
      user_id: 'user-a',
      is_hidden: 0,
      is_applied: 0,
      metadata_json: JSON.stringify({
        activityType: 'IN_PASSENGER_VEHICLE',
        durationMinutes: 423,
        distanceMeters: 2450,
        startLocation: { lat: 37.2725767, lng: 126.8282051 },
        endLocation: { lat: 37.27258, lng: 126.82820 }
      })
    },
    {
      id: 'home-2',
      journal_date: '2026-12-12',
      timestamp: '2026-12-12T09:02:26',
      source: 'owntracks',
      category: 'location',
      title: '새솔동 일대',
      lat: 37.2725834,
      lng: 126.8282005,
      user_id: 'user-a',
      is_hidden: 0,
      is_applied: 0,
      metadata_json: JSON.stringify({ semanticType: 'VISIT', durationMinutes: 1 })
    },
    // Coarse OwnTracks activity wrapping detailed Timeline leg + destination visit -> should be dropped
    {
      id: 'act-coarse-wrap',
      journal_date: '2026-12-12',
      timestamp: '2026-12-12T09:02:26',
      source: 'owntracks',
      category: 'location',
      title: '차량 이동',
      lat: 37.2725834,
      lng: 126.8282005,
      user_id: 'user-a',
      is_hidden: 0,
      is_applied: 0,
      metadata_json: JSON.stringify({
        activityType: 'IN_PASSENGER_VEHICLE',
        endTime: '2026-12-12T13:35:00',
        durationMinutes: 273,
        distanceMeters: 20188
      })
    },
    // Short GPS jitter (< 100m) -> should be dropped
    {
      id: 'act-jitter',
      journal_date: '2026-12-12',
      timestamp: '2026-12-12T09:15:00',
      source: 'owntracks',
      category: 'location',
      title: '도보 이동',
      lat: 37.2726,
      lng: 126.8283,
      user_id: 'user-a',
      is_hidden: 0,
      is_applied: 0,
      metadata_json: JSON.stringify({ activityType: 'WALKING', durationMinutes: 2, distanceMeters: 45 })
    },
    // Genuine one-way transit leg -> must be kept for list display
    {
      id: 'act-real-trip',
      journal_date: '2026-12-12',
      timestamp: '2026-12-12T12:13:55',
      source: 'timeline',
      category: 'location',
      title: '차량 이동',
      lat: 37.2727105,
      lng: 126.8283053,
      user_id: 'user-a',
      is_hidden: 0,
      is_applied: 0,
      metadata_json: JSON.stringify({
        activityType: 'IN_PASSENGER_VEHICLE',
        endTime: '2026-12-12T12:35:00',
        distanceMeters: 10482,
        startLocation: { lat: 37.2727105, lng: 126.8283053 },
        endLocation: { lat: 37.2891962, lng: 126.8733891 }
      })
    },
    {
      id: 'dest-visit',
      journal_date: '2026-12-12',
      timestamp: '2026-12-12T12:35:54',
      source: 'timeline',
      category: 'location',
      title: '본오동 해안로',
      lat: 37.2891962,
      lng: 126.8733891,
      user_id: 'user-a',
      is_hidden: 0,
      is_applied: 0,
      metadata_json: JSON.stringify({ semanticType: 'VISIT', endTime: '2026-12-12T13:17:00' })
    },
    // Already reflected jitter activity -> must be preserved
    {
      id: 'act-applied',
      journal_date: '2026-12-12',
      timestamp: '2026-12-12T13:20:00',
      source: 'timeline',
      category: 'location',
      title: '도보 이동',
      lat: 37.2892,
      lng: 126.8734,
      user_id: 'user-a',
      is_hidden: 0,
      is_applied: 1,
      metadata_json: JSON.stringify({ activityType: 'WALKING', durationMinutes: 5, distanceMeters: 60 })
    }
  ]

  const refined = refineTimelineEvents(rows)
  const ids = refined.map(r => r.id)
  assert.deepEqual(ids, ['home-1', 'act-real-trip', 'dest-visit', 'act-applied'])
  assert.equal(refined[0].duration_minutes, 474)
})

test('zipBuilder creates valid PKZIP archive with UTF-8 markdown contents', () => {
  const sampleMd = '---\ndate: "2026-12-07"\ntitle: "Waylog 테스트"\n---\n\n오늘의 기록\n'
  const zip = buildZipBuffer([
    { filename: '2026-12-07.md', content: sampleMd },
    { filename: '2026-12-06.md', content: '# 어제\n' }
  ])

  // Verify PKZIP local header signature & EOCD signature
  assert.equal(zip.readUInt32LE(0), 0x04034b50)
  const eocdOffset = zip.length - 22
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50)
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 2)

  // Extract first entry payload and verify roundtrip
  const nameLen = zip.readUInt16LE(26)
  const compressedSize = zip.readUInt32LE(18)
  const name = zip.subarray(30, 30 + nameLen).toString('utf8')
  assert.equal(name, '2026-12-07.md')
  const compressed = zip.subarray(30 + nameLen, 30 + nameLen + compressedSize)
  assert.equal(inflateRawSync(compressed).toString('utf8'), sampleMd)
})

test('locationMatcher matches saved locations by radius and prioritizes custom source', () => {
  assert.equal(DEFAULT_LOCATION_RADIUS_METERS, 30)
  assert.equal(normalizeLocationRadius(undefined), 30)
  assert.equal(normalizeLocationRadius(5), 10)
  assert.equal(normalizeLocationRadius(2500), 1000)
  assert.equal(normalizeLocationRadius(45.6), 46)

  const savedPlaces = [
    {
      coord_key: '37.5000,127.0000',
      lat: 37.5,
      lng: 127.0,
      title: '카카오 건물명',
      address: '서울시 강남구',
      source: 'kakao',
      radius: 30
    },
    {
      coord_key: '37.5001,127.0000',
      lat: 37.5001,
      lng: 127.0,
      title: '우리 집',
      address: '서울시 강남구',
      source: 'custom',
      radius: 30
    },
    {
      coord_key: '37.5100,127.0000',
      lat: 37.51,
      lng: 127.0,
      title: 'OSM 도로명',
      address: '서울시 강남구',
      source: 'osm',
      radius: 30
    },
    {
      coord_key: '37.5200,127.0000',
      lat: 37.52,
      lng: 127.0,
      title: '대형 캠퍼스',
      address: '서울시 서초구',
      source: 'naver',
      radius: 150
    }
  ]

  // 1) Overlapping 30m radii: custom wins over closer kakao entry
  const customWin = selectBestSavedLocation(savedPlaces, 37.5, 127.0, true)
  assert.equal(customWin?.title, '우리 집')
  assert.equal(customWin?.source, 'custom')

  // 2) Within 30m default radius (~22m north of custom pin) still matches custom
  const nearbyCustom = selectBestSavedLocation(savedPlaces, 37.5003, 127.0, true)
  assert.equal(nearbyCustom?.title, '우리 집')

  // 3) Outside 30m radius (~55m north) does not match
  const tooFar = selectBestSavedLocation(savedPlaces, 37.5006, 127.0, true)
  assert.equal(tooFar, null)

  // 4) Extended 150m radius matches ~111m away
  const campusMatch = selectBestSavedLocation(savedPlaces, 37.521, 127.0, true)
  assert.equal(campusMatch?.title, '대형 캠퍼스')

  // 5) OSM is skipped when Kakao key exists (upgradable), but matched when Kakao key is absent
  assert.equal(selectBestSavedLocation(savedPlaces, 37.51, 127.0, true), null)
  assert.equal(selectBestSavedLocation(savedPlaces, 37.51, 127.0, false)?.title, 'OSM 도로명')

  // 6) Radius deduplication with seq id PK
  assert.equal(formatCoordKey(37.5665432, 126.9780123), '37.56654,126.97801')
  const seqRows = [
    { id: 1, coord_key: '37.50000,127.00000', lat: 37.5, lng: 127.0, title: '1층 스타벅스', address: '서울시 강남구', source: 'custom', radius: 30 },
    { id: 2, coord_key: '37.50005,127.00000', lat: 37.50005, lng: 127.0, title: '카카오 건물명', address: '서울시 강남구', source: 'kakao', radius: 30 }
  ]

  // Auto-geocode dedup targets kakao/osm row (#2) without overwriting custom (#1)
  const autoDup = findRadiusDuplicate(seqRows, 37.50006, 127.0, { mode: 'autoGeocode', radiusMeters: 30 })
  assert.equal(autoDup?.id, 2)

  // Named place dedup: same title within radius is detected as duplicate
  const sameNameDup = findRadiusDuplicate(seqRows, 37.50002, 127.0, { mode: 'namedPlace', title: '1층 스타벅스', radiusMeters: 30 })
  assert.equal(sameNameDup?.id, 1)

  // Named place dedup: different title in same building is allowed (null = not duplicate)
  const diffFloorPlace = findRadiusDuplicate(seqRows, 37.5, 127.0, { mode: 'namedPlace', title: '3층 치과', radiusMeters: 30 })
  assert.equal(diffFloorPlace, null)

  // 7) Exact duplicate check & radius tree grouping
  assert.equal(
    isExactDuplicateLocation(
      { lat: 37.5, lng: 127.0, title: '스타벅스 강남점', address: '강남대로 1', radius: 30 },
      { lat: 37.50001, lng: 127.0, title: '스타벅스  강남점', address: '강남대로 1', radius: 30 }
    ),
    true
  )
  assert.equal(
    isExactDuplicateLocation(
      { lat: 37.5, lng: 127.0, title: '1층 스타벅스', address: '강남대로 1', radius: 30 },
      { lat: 37.5, lng: 127.0, title: '3층 치과', address: '강남대로 1', radius: 30 }
    ),
    false
  )

  const treeGroups = groupLocationsByRadius([
    { id: 10, coord_key: '37.50000,127.00000', lat: 37.5, lng: 127.0, title: '카카오 건물', address: '강남', source: 'kakao', radius: 30, updated_at: '2026-12-11 10:00:00' },
    { id: 11, coord_key: '37.50005,127.00000', lat: 37.50005, lng: 127.0, title: '1층 스타벅스', address: '강남', source: 'custom', radius: 30, updated_at: '2026-12-11 10:05:00' },
    { id: 12, coord_key: '37.50010,127.00000', lat: 37.5001, lng: 127.0, title: '3층 치과', address: '강남', source: 'naver', radius: 30, updated_at: '2026-12-11 10:02:00' },
    { id: 13, coord_key: '37.55000,127.05000', lat: 37.55, lng: 127.05, title: '멀리 떨어진 공원', address: '송파', source: 'kakao', radius: 30, updated_at: '2026-12-11 11:00:00' }
  ])

  // Should form 2 groups: standalone park (#13, latest) and overlapping cluster led by custom (#11) with 2 children (#10, #12)
  assert.equal(treeGroups.length, 2)
  const cluster = treeGroups.find(g => g.parent.id === 11)
  assert.ok(cluster)
  assert.equal(cluster.children.length, 2)
  assert.equal(cluster.group_size, 3)
  assert.deepEqual(cluster.children.map(c => c.id).sort((a, b) => a - b), [10, 12])
})

test('locationMatcher prioritizes per-user personal overrides over admin system locations and isolates users', () => {
  const candidates = [
    {
      id: 1,
      coord_key: '37.50000,127.00000',
      lat: 37.5,
      lng: 127.0,
      title: '시스템 공용 본사',
      address: '서울시 강남구 테헤란로 1',
      source: 'custom',
      radius: 30,
      user_id: 'admin-1',
      owner_admin_yn: 'Y',
      updated_at: '2026-12-11 09:00:00'
    },
    {
      id: 2,
      coord_key: '37.50003,127.00000',
      lat: 37.50003,
      lng: 127.0,
      title: '민수의 회사',
      address: '서울시 강남구 테헤란로 1',
      source: 'custom',
      radius: 30,
      user_id: 'user-a',
      owner_admin_yn: 'N',
      updated_at: '2026-12-11 09:05:00'
    },
    {
      id: 3,
      coord_key: '37.50002,127.00000',
      lat: 37.50002,
      lng: 127.0,
      title: '영희의 작업실',
      address: '서울시 강남구 테헤란로 1',
      source: 'custom',
      radius: 30,
      user_id: 'user-b',
      owner_admin_yn: 'N',
      updated_at: '2026-12-11 09:10:00'
    }
  ]

  // User A (admin_yn='N') gets their own personal override even though Admin's system custom is slightly closer
  const matchA = selectBestSavedLocation(candidates, 37.5, 127.0, true, 'user-a')
  assert.equal(matchA?.id, 2)
  assert.equal(matchA?.title, '민수의 회사')

  // User B (admin_yn='N') gets their own personal override and never sees User A's
  const matchB = selectBestSavedLocation(candidates, 37.5, 127.0, true, 'user-b')
  assert.equal(matchB?.id, 3)
  assert.equal(matchB?.title, '영희의 작업실')

  // User C (no personal override) falls back to Admin's system location (non-null user_id='admin-1', owner_admin_yn='Y')
  const matchC = selectBestSavedLocation(candidates, 37.5, 127.0, true, 'user-c')
  assert.equal(matchC?.id, 1)
  assert.equal(matchC?.title, '시스템 공용 본사')

  // Admin ('admin-1') sees system location and never leaks User A or User B's personal rows
  const matchAdmin = selectBestSavedLocation(candidates, 37.5, 127.0, true, 'admin-1')
  assert.equal(matchAdmin?.id, 1)

  // user_id='system' rows must ALWAYS be treated as system even when LEFT JOIN user yields owner_admin_yn='N'
  assert.equal(
    isSystemLocationCandidate({
      coord_key: '37.50000,127.00000',
      lat: 37.5,
      lng: 127.0,
      title: '카카오 건물',
      address: '서울',
      source: 'kakao',
      user_id: 'system',
      owner_admin_yn: 'N'
    }),
    true
  )

  // Tree grouping for User A promotes User A's personal override (#2) above Admin's system custom (#1)
  const visibleToA = candidates.filter(c => c.owner_admin_yn === 'Y' || c.user_id === 'user-a')
  const groupsForA = groupLocationsByRadius(visibleToA, 'user-a')
  assert.equal(groupsForA.length, 1)
  assert.equal(groupsForA[0].parent.id, 2)
  assert.equal(groupsForA[0].children.length, 1)
  assert.equal(groupsForA[0].children[0].id, 1)
})

test('expenseParser leaves amount 0 for non-payment text so ingest skips it', () => {
  assert.equal(parseExpensePayload({ rawSms: '테스트]' }).amount, 0)
  assert.equal(parseExpensePayload({ rawSms: '[Web발신] 인증번호 [482913]를 입력해 주세요' }).amount, 0)
  assert.equal(parseExpensePayload({ rawSms: '교보문고 4,000원 승인' }).amount, 4000)
})

test('expenseParser parses Korean Pay and card push notifications accurately', () => {
  const samsung = parseExpensePayload({
    appName: 'Samsung Wallet',
    rawText: '[삼성페이] 신한카드 5,500원 결제 완료 스타벅스 강남역점',
    timestamp: '2026-12-07T09:15:00'
  })
  assert.equal(samsung.merchant, '스타벅스 강남역점')
  assert.equal(samsung.amount, 5500)
  assert.equal(samsung.payMethod, '삼성페이 · 신한카드')
  assert.equal(samsung.category, 'cafe')
  assert.equal(samsung.isCancel, false)

  const naver = parseExpensePayload({
    appName: '네이버페이',
    rawText: '[네이버페이] 15,000원 현장결제(을지면옥 평양냉면)',
    timestamp: '2026-12-07T12:30:00'
  })
  assert.equal(naver.merchant, '을지면옥 평양냉면')
  assert.equal(naver.amount, 15000)
  assert.equal(naver.payMethod, '네이버페이')
  assert.equal(naver.category, 'meal')

  const toss = parseExpensePayload({
    appName: '토스',
    rawText: '토스뱅크 체크카드 8,900원 결제 | GS25 강남역점',
    timestamp: '2026-12-07T15:00:00'
  })
  assert.equal(toss.merchant, 'GS25 강남역점')
  assert.equal(toss.amount, 8900)
  assert.equal(toss.category, 'shopping')

  const cancel = parseExpensePayload({
    rawText: '신한카드 승인취소 5,500원 스타벅스 강남역점',
    timestamp: '2026-12-07T09:20:00'
  })
  assert.equal(cancel.isCancel, true)
  assert.ok(cancel.title.startsWith('[취소] '))

  // Deterministic dedupId for identical Apple Pay payload
  const apple1 = parseExpensePayload({
    merchant: '교보문고 강남점',
    amount: 28000,
    payMethod: '애플페이 · 현대카드',
    timestamp: '2026-12-07T16:10:00'
  })
  const apple2 = parseExpensePayload({
    merchant: '교보문고 강남점',
    amount: 28000,
    payMethod: '애플페이 · 현대카드',
    timestamp: '2026-12-07T16:10:42'
  })
  assert.equal(apple1.category, 'shopping')
  assert.equal(apple1.dedupId, apple2.dedupId)
})

test('exifParser extracts GPS coordinates and DateTimeOriginal from JPEG APP1', () => {
  // Build minimal valid Little-Endian JPEG + EXIF APP1 buffer
  const tiff = Buffer.alloc(256, 0)
  tiff.write('II', 0, 'ascii')
  tiff.writeUInt16LE(0x002a, 2)
  tiff.writeUInt32LE(8, 4) // IFD0 at offset 8

  // IFD0: 2 entries (ExifIFDPointer 0x8769 -> 40, GPSInfoIFDPointer 0x8825 -> 80)
  tiff.writeUInt16LE(2, 8)
  tiff.writeUInt16LE(0x8769, 10)
  tiff.writeUInt16LE(4, 12)
  tiff.writeUInt32LE(1, 14)
  tiff.writeUInt32LE(40, 18)

  tiff.writeUInt16LE(0x8825, 22)
  tiff.writeUInt16LE(4, 24)
  tiff.writeUInt32LE(1, 26)
  tiff.writeUInt32LE(80, 30)

  // ExifIFD at 40: 1 entry (DateTimeOriginal 0x9003 -> offset 60, 20 bytes)
  tiff.writeUInt16LE(1, 40)
  tiff.writeUInt16LE(0x9003, 42)
  tiff.writeUInt16LE(2, 44)
  tiff.writeUInt32LE(20, 46)
  tiff.writeUInt32LE(60, 50)
  tiff.write('2026:12:07 14:30:15\0', 60, 'ascii')

  // GPS IFD at 80: 4 entries (LatRef N, Lat 37°30'0", LngRef E, Lng 127°1'30")
  tiff.writeUInt16LE(4, 80)
  // 0x0001 LatRef 'N\0'
  tiff.writeUInt16LE(0x0001, 82)
  tiff.writeUInt16LE(2, 84)
  tiff.writeUInt32LE(2, 86)
  tiff.write('N\0', 90, 'ascii')
  // 0x0002 Lat rationals at 140
  tiff.writeUInt16LE(0x0002, 94)
  tiff.writeUInt16LE(5, 96)
  tiff.writeUInt32LE(3, 98)
  tiff.writeUInt32LE(140, 102)
  // 0x0003 LngRef 'E\0'
  tiff.writeUInt16LE(0x0003, 106)
  tiff.writeUInt16LE(2, 108)
  tiff.writeUInt32LE(2, 110)
  tiff.write('E\0', 114, 'ascii')
  // 0x0004 Lng rationals at 164
  tiff.writeUInt16LE(0x0004, 118)
  tiff.writeUInt16LE(5, 120)
  tiff.writeUInt32LE(3, 122)
  tiff.writeUInt32LE(164, 126)

  // Write Lat = 37 deg, 30 min, 0 sec => 37.5
  tiff.writeUInt32LE(37, 140)
  tiff.writeUInt32LE(1, 144)
  tiff.writeUInt32LE(30, 148)
  tiff.writeUInt32LE(1, 152)
  tiff.writeUInt32LE(0, 156)
  tiff.writeUInt32LE(1, 160)

  // Write Lng = 127 deg, 1 min, 30 sec => 127.025
  tiff.writeUInt32LE(127, 164)
  tiff.writeUInt32LE(1, 168)
  tiff.writeUInt32LE(1, 172)
  tiff.writeUInt32LE(1, 176)
  tiff.writeUInt32LE(30, 180)
  tiff.writeUInt32LE(1, 184)

  const app1Payload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff])
  const app1Header = Buffer.alloc(4)
  app1Header[0] = 0xff
  app1Header[1] = 0xe1
  app1Header.writeUInt16BE(app1Payload.length + 2, 2)

  const jpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app1Header,
    app1Payload,
    Buffer.from([0xff, 0xd9])
  ])

  assert.deepEqual(detectImageMimeFromMagicBytes(jpeg), { mime: 'image/jpeg', ext: 'jpg' })
  const exif = extractExifFromJpeg(jpeg)
  assert.equal(exif.lat, 37.5)
  assert.equal(exif.lng, 127.025)
  assert.equal(exif.takenAt, '2026-12-07T14:30:15')
})

test('photoMatcher matches photos to timeline visit locations by GPS and time', () => {
  const events = [
    {
      id: 'ev-cafe',
      journal_date: '2026-12-07',
      timestamp: '2026-12-07T14:00:00',
      title: '스타벅스 강남역점',
      lat: 37.5,
      lng: 127.025,
      metadata_json: JSON.stringify({ endTime: '2026-12-07T15:00:00' })
    },
    {
      id: 'ev-dinner',
      journal_date: '2026-12-07',
      timestamp: '2026-12-07T18:30:00',
      title: '을지면옥',
      lat: 37.5665,
      lng: 126.992,
      metadata_json: JSON.stringify({ endTime: '2026-12-07T19:40:00' })
    }
  ]

  // 1) GPS + stay time match
  const m1 = matchPhotoToEvent(events, {
    lat: 37.5002,
    lng: 127.0251,
    takenAt: '2026-12-07T14:30:00'
  })
  assert.equal(m1?.event.id, 'ev-cafe')
  assert.equal(m1?.matchReason, 'gps_and_time')

  // 2) No GPS -> time-only fallback match
  const m2 = matchPhotoToEvent(events, {
    lat: null,
    lng: null,
    takenAt: '2026-12-07T19:00:00'
  })
  assert.equal(m2?.event.id, 'ev-dinner')
  assert.equal(m2?.matchReason, 'time_only')

  // 3) Far away and unrelated time -> null
  const m3 = matchPhotoToEvent(events, {
    lat: 35.1,
    lng: 129.0,
    takenAt: '2026-12-07T08:00:00'
  })
  assert.equal(m3, null)
})

test('photoFolderScanner parses paths cleanly and guards root boundaries', () => {
  const roots = parsePhotoLibraryPaths('"D:\\Photos"\n  D:\\Photos  \nG:\\My Drive\\Waylog\n')
  assert.equal(roots.length, 2)

  assert.equal(isPathInsideRoots('D:\\Photos\\2026\\img1.jpg', roots), true)
  assert.equal(isPathInsideRoots('d:\\photos\\sub\\img2.jpg', roots), true)
  // Must NOT match sibling directory sharing prefix ("Photos2")
  assert.equal(isPathInsideRoots('D:\\Photos2\\secret.jpg', roots), false)
  // Must NOT allow path traversal outside root
  assert.equal(isPathInsideRoots('D:\\Photos\\..\\secret.txt', roots), false)
})

test('s3Client generates valid AWS SigV4 pre-signed URLs for R2 and OCI S3', () => {
  const cfg = {
    endpoint: 'https://abc123.r2.cloudflarestorage.com',
    bucket: 'waylog-photos',
    region: 'auto',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'super-secret-key'
  }

  const fixedDate = new Date('2026-12-07T02:00:00.000Z')
  const putUrl = presignS3Url(cfg, 'PUT', 'photos/2026-12/test-photo.jpg', { expiresIn: 600, now: fixedDate })
  const parsed = new URL(putUrl)

  assert.equal(parsed.origin, 'https://abc123.r2.cloudflarestorage.com')
  assert.equal(parsed.pathname, '/waylog-photos/photos/2026-12/test-photo.jpg')
  assert.equal(parsed.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256')
  assert.equal(parsed.searchParams.get('X-Amz-Credential'), 'AKIAEXAMPLE/20261207/auto/s3/aws4_request')
  assert.equal(parsed.searchParams.get('X-Amz-Date'), '20261207T020000Z')
  assert.equal(parsed.searchParams.get('X-Amz-Expires'), '600')
  assert.equal(parsed.searchParams.get('X-Amz-SignedHeaders'), 'host')
  assert.match(parsed.searchParams.get('X-Amz-Signature') || '', /^[0-9a-f]{64}$/)

  const publicUrl = getS3ObjectReadUrl(
    { ...cfg, publicBaseUrl: 'https://cdn.waylog.app' },
    'photos/2026-12/test-photo.jpg'
  )
  assert.equal(publicUrl, 'https://cdn.waylog.app/photos/2026-12/test-photo.jpg')
})

test('shared Uint8Array exifParser runs identically without Node Buffer', () => {
  const empty = extractExifFromJpegBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
  assert.deepEqual(empty, { lat: null, lng: null, takenAt: null })
})

test('whatsappParser verifies HMAC signatures, extracts messages, and classifies memos vs expenses', () => {
  const secret = 'my-meta-app-secret'
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              contacts: [{ wa_id: '821012345678', profile: { name: '홍길동' } }],
              messages: [
                {
                  id: 'wamid.test.1',
                  from: '821012345678',
                  timestamp: '1765063800', // 2025-12-06T23:30:00Z -> 2025-12-07T08:30:00 KST
                  type: 'text',
                  text: { body: '오늘 아침 산책 완료\n날씨가 아주 맑았다.' }
                },
                {
                  id: 'wamid.test.2',
                  from: '821012345678',
                  timestamp: '1765067400',
                  type: 'text',
                  text: { body: '#지출 스타벅스 아이스아메리카노 4,500원' }
                },
                {
                  id: 'wamid.test.3',
                  from: '821012345678',
                  timestamp: '1765071000',
                  type: 'location',
                  location: { latitude: 37.5665, longitude: 126.978, name: '서울시청', address: '서울 중구 세종대로 110' }
                },
                {
                  id: 'wamid.test.4',
                  from: '821012345678',
                  timestamp: '1765074600',
                  type: 'image',
                  image: { id: 'media-999', mime_type: 'image/jpeg', caption: '점심 라멘' }
                }
              ]
            }
          }
        ]
      }
    ]
  })

  const validSig = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`
  assert.equal(verifyWhatsAppSignature(rawBody, validSig, secret), true)
  assert.equal(verifyWhatsAppSignature(rawBody, 'sha256=deadbeef', secret), false)

  const allowed = parseWhatsAppAllowedNumbers('+82 10-1234-5678, 821099998888')
  assert.equal(allowed.has('821012345678'), true)
  assert.equal(allowed.has('821000000000'), false)

  const userMap = parseWhatsAppUserMap('8210-1234-5678:hong@gmail.com')
  assert.equal(userMap.get('821012345678'), 'hong@gmail.com')

  const extracted = extractWhatsAppMessages(JSON.parse(rawBody))
  assert.equal(extracted.length, 4)
  assert.equal(extracted[0].type, 'text')
  assert.equal(extracted[0].senderName, '홍길동')
  assert.equal(extracted[0].dateStr, '2025-12-07')
  assert.equal(extracted[0].timestamp, '2025-12-07T08:30:00')
  assert.equal(extracted[2].type, 'location')
  assert.equal(extracted[2].location?.name, '서울시청')
  assert.equal(extracted[3].type, 'image')
  assert.equal(extracted[3].image?.mediaId, 'media-999')

  const memoCls = classifyWhatsAppText(extracted[0].text)
  assert.equal(memoCls.kind, 'memo')
  assert.equal(memoCls.title, '오늘 아침 산책 완료')
  assert.equal(memoCls.description, '날씨가 아주 맑았다.')

  const expCls = classifyWhatsAppText(extracted[1].text)
  assert.equal(expCls.kind, 'expense')
  assert.equal(expCls.cleanText, '스타벅스 아이스아메리카노 4,500원')

  const forcedMemo = classifyWhatsAppText('#메모 오늘 15,000원짜리 책 읽음')
  assert.equal(forcedMemo.kind, 'memo')
})

test('owntracksConfig generates unique device credentials and valid .otrc deep link', () => {
  const first = generateAutoDeviceCredentials(
    { id: 'u1', name: '홍길동', email: 'hong.gildong@example.com' },
    []
  )
  assert.equal(first.owntracks_username, 'honggildong')
  assert.equal(first.device_id, 'phone')
  assert.equal(first.tracker_id, 'HO')

  const second = generateAutoDeviceCredentials(
    { id: 'u1', name: '홍길동', email: 'hong.gildong@example.com' },
    [first]
  )
  assert.equal(second.owntracks_username, 'honggildong')
  assert.equal(second.device_id, 'phone2')
  assert.notEqual(second.tracker_id, first.tracker_id)
  assert.equal(second.tracker_id.length, 2)

  const waypoints = buildOwnTracksWaypoints([
    { title: '우리 집', lat: 37.5, lng: 127.0, radius: 5 },
    { title: '회사', lat: 37.55, lng: 127.05, radius: 2000 }
  ], 1700000000)
  assert.equal(waypoints.length, 2)
  assert.equal(waypoints[0]._type, 'waypoint')
  assert.equal(waypoints[0].rad, 10)
  assert.equal(waypoints[1].rad, 1000)
  assert.equal(MAX_OWNTRACKS_WAYPOINTS, 10)

  const cappedWaypoints = buildOwnTracksWaypoints(
    Array.from({ length: 15 }, (_, i) => ({
      title: `장소 ${i + 1}`,
      lat: 37.5 + i * 0.001,
      lng: 127.0,
      radius: 30
    }))
  )
  assert.equal(cappedWaypoints.length, 10)

  const payload = buildOwnTracksConfigPayload({
    url: 'https://diary.gactuary.com/api/owntracks/push?token=testtoken12345678',
    username: first.owntracks_username,
    deviceId: first.device_id,
    trackerId: first.tracker_id,
    waypoints
  })
  assert.equal(payload._type, 'configuration')
  assert.equal(payload.mode, 3)
  assert.equal(payload.monitoring, 1)
  assert.equal(payload.tid, 'HO')
  assert.equal(payload.waypoints?.length, 2)

  const link = buildOwnTracksDeepLink(payload)
  assert.ok(link.startsWith('owntracks:///config?inline='))
  const decoded = JSON.parse(Buffer.from(decodeURIComponent(link.split('inline=')[1]), 'base64').toString('utf8'))
  assert.equal(decoded.url, payload.url)
  assert.equal(decoded.username, 'honggildong')
  assert.equal(decoded.tid, 'HO')
  assert.equal(decoded.waypoints.length, 2)
  assert.equal(decoded.waypoints[0].desc, '우리 집')
})

test('locationMatcher prioritizes personal > org-shared > system and isolates other orgs', () => {
  const candidates = [
    {
      id: 1,
      coord_key: '37.50000,127.00000',
      lat: 37.5,
      lng: 127.0,
      title: '시스템 공용 아파트',
      address: '서울시 강남구',
      source: 'custom',
      radius: 50,
      user_id: 'admin-1',
      owner_admin_yn: 'Y'
    },
    {
      id: 2,
      coord_key: '37.50000,127.00000',
      lat: 37.5,
      lng: 127.0,
      title: '우리 가족 집',
      address: '서울시 강남구',
      source: 'custom',
      radius: 50,
      user_id: 'dad-1',
      organization_id: 'org-family',
      owner_admin_yn: 'N'
    },
    {
      id: 3,
      coord_key: '37.50000,127.00000',
      lat: 37.5,
      lng: 127.0,
      title: '내 방',
      address: '서울시 강남구',
      source: 'custom',
      radius: 50,
      user_id: 'mom-1',
      owner_admin_yn: 'N'
    }
  ]

  // 1) 조직 멤버(개인 설정 없음) → 조직 공유가 시스템 공용보다 우선
  const forKid = selectBestSavedLocation(candidates, 37.5, 127.0, true, 'kid-1', ['org-family'])
  assert.equal(forKid?.title, '우리 가족 집')

  // 2) 조직 멤버 + 본인 개인 설정 있음 → 개인 설정이 조직 공유보다 최우선
  const forMom = selectBestSavedLocation(candidates, 37.5, 127.0, true, 'mom-1', ['org-family'])
  assert.equal(forMom?.title, '내 방')

  // 3) 다른 조직 사용자 → 타 조직 공유 장소는 볼 수 없고 시스템 공용으로 매칭
  const forOutsider = selectBestSavedLocation(candidates, 37.5, 127.0, true, 'other-1', ['org-other'])
  assert.equal(forOutsider?.title, '시스템 공용 아파트')
})

test('macrodroidTemplate builds valid .macro JSON and parseFlexibleWebhookBody recovers multiline JSON', async () => {
  const { buildMacroDroidExpenseTemplate, KOREAN_PAY_APPS } = await import('../shared/utils/macrodroidTemplate.ts')
  const { parseFlexibleWebhookBody } = await import('../server/utils/expenseParser.ts')

  const url = 'https://diary.gactuary.com/api/sync/expense?token=glog_exp_testtoken1234567890'
  const tpl = buildMacroDroidExpenseTemplate({ webhookUrl: url })
  assert.equal(tpl.macroExportVersion, 1)
  assert.equal(typeof tpl.macro.m_GUID, 'number')
  assert.equal(tpl.macro.m_triggerList.length, 1)
  assert.equal(tpl.macro.m_triggerList[0].m_classType, 'NotificationTrigger')
  assert.equal(tpl.macro.m_triggerList[0].m_packageNameList.length, KOREAN_PAY_APPS.length)
  assert.equal(tpl.macro.m_actionList.length, 1)
  assert.equal(tpl.macro.m_actionList[0].m_classType, 'HttpRequestAction')
  assert.equal(tpl.macro.m_actionList[0].requestConfig.urlToOpen, url)
  assert.equal(tpl.macro.m_actionList[0].requestConfig.requestType, 1)

  // MacroDroid multi-line notification inside JSON string
  const brokenMultilineJson = '{"appName":"삼성월렛","notificationTitle":"결제 완료","notificationBody":"신한카드 5,500원\n스타벅스 강남역점"}'
  const recovered = parseFlexibleWebhookBody(brokenMultilineJson, 'application/json')
  assert.equal(recovered.appName, '삼성월렛')
  assert.equal(recovered.notificationBody, '신한카드 5,500원\n스타벅스 강남역점')

  // Form-urlencoded body
  const formParsed = parseFlexibleWebhookBody('appName=Toss&rawText=8900%EC%9B%90', 'application/x-www-form-urlencoded')
  assert.equal(formParsed.appName, 'Toss')
  assert.equal(formParsed.rawText, '8900원')

  // Plain text fallback
  const plainParsed = parseFlexibleWebhookBody('[현대카드] 승인 28,000원 교보문고', 'text/plain')
  assert.equal(plainParsed.rawText, '[현대카드] 승인 28,000원 교보문고')
})

test('s3Client signs ListObjectsV2 URL and parses XML response with XML entity decoding', async () => {
  const { presignS3ListUrl, parseS3ListObjectsXml } = await import('../server/utils/s3Client.ts')

  const cfg = {
    endpoint: 'https://account123.r2.cloudflarestorage.com',
    bucket: 'glog-photos',
    region: 'auto',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'SECRETEXAMPLE'
  }

  const listUrl = presignS3ListUrl(
    cfg,
    { prefix: 'photos/u/user_01/', maxKeys: 200 },
    { now: new Date('2026-12-15T00:00:00Z'), expiresIn: 300 }
  )
  assert.ok(listUrl.startsWith('https://account123.r2.cloudflarestorage.com/glog-photos?'))
  assert.ok(listUrl.includes('list-type=2'))
  assert.ok(listUrl.includes('prefix=photos%2Fu%2Fuser_01%2F'))
  assert.ok(listUrl.includes('X-Amz-Signature='))

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <ListBucketResult>
      <IsTruncated>true</IsTruncated>
      <NextContinuationToken>tok+123</NextContinuationToken>
      <Contents>
        <Key>photos/u/user_01/2026-12/IMG_001&amp;2.jpg</Key>
        <LastModified>2026-12-15T03:00:00.000Z</LastModified>
        <Size>123456</Size>
      </Contents>
      <Contents>
        <Key>photos/u/user_01/2026-12/IMG_002.webp</Key>
        <LastModified>2026-12-15T04:00:00.000Z</LastModified>
        <Size>65432</Size>
      </Contents>
    </ListBucketResult>`

  const parsed = parseS3ListObjectsXml(xml)
  assert.equal(parsed.isTruncated, true)
  assert.equal(parsed.nextContinuationToken, 'tok+123')
  assert.equal(parsed.objects.length, 2)
  assert.equal(parsed.objects[0].key, 'photos/u/user_01/2026-12/IMG_001&2.jpg')
  assert.equal(parsed.objects[0].size, 123456)
  assert.equal(parsed.objects[1].key, 'photos/u/user_01/2026-12/IMG_002.webp')

  // response-content-type override for pre-signed image GET URLs
  const readUrl = getS3ObjectReadUrl(cfg, 'photos/u/user_01/20261215_200637.jpg', 3600)
  assert.ok(readUrl.includes('response-content-type=image%2Fjpeg'))
})

test('photoMatcher infers open-ended stay windows for OwnTracks visits without endTime', () => {
  const events = [
    {
      id: 'ev-office',
      journal_date: '2026-12-15',
      timestamp: '2026-12-15T12:28:25',
      title: '회사',
      lat: 37.2757,
      lng: 126.8259,
      source: 'owntracks'
    },
    {
      id: 'ev-home',
      journal_date: '2026-12-15',
      timestamp: '2026-12-15T16:55:33',
      title: '우리집',
      lat: 37.2725,
      lng: 126.8281,
      source: 'owntracks'
    }
  ]

  // Photo taken at 20:06 without GPS matches the active open-ended stay at home
  const homeMatch = matchPhotoToEvent(events, {
    lat: null,
    lng: null,
    takenAt: '2026-12-15T20:06:37'
  })
  assert.equal(homeMatch?.event.id, 'ev-home')
  assert.equal(homeMatch?.matchReason, 'time_only')

  // Photo taken at 14:30 without GPS matches office stay inferred up to 16:55
  const officeMatch = matchPhotoToEvent(events, {
    lat: null,
    lng: null,
    takenAt: '2026-12-15T14:30:00'
  })
  assert.equal(officeMatch?.event.id, 'ev-office')

  // Photo taken at 20:06 WITH far-away GPS (Busan) must NOT falsely match home
  const farAway = matchPhotoToEvent(events, {
    lat: 35.1796,
    lng: 129.0756,
    takenAt: '2026-12-15T20:06:37'
  })
  assert.equal(farAway, null)
})

test('telegramParser extracts /start link codes, text, photos, locations, and verifies secret token', async () => {
  const { extractTelegramMessage, verifyTelegramSecretToken } = await import('../server/utils/telegramParser.ts')

  assert.equal(verifyTelegramSecretToken('my-secret', 'my-secret'), true)
  assert.equal(verifyTelegramSecretToken('wrong', 'my-secret'), false)
  assert.equal(verifyTelegramSecretToken('', ''), true)

  // /start <linkCode>
  const startMsg = extractTelegramMessage({
    update_id: 101,
    message: {
      message_id: 10,
      date: 1797336000,
      chat: { id: 987654321, type: 'private' },
      from: { id: 987654321, is_bot: false, first_name: 'Hong', username: 'hong_dev' },
      text: '/start tg_abc123def456'
    }
  })
  assert.equal(startMsg?.kind, 'start')
  assert.equal(startMsg?.linkCode, 'tg_abc123def456')
  assert.equal(startMsg?.chatId, '987654321')
  assert.equal(startMsg?.senderUsername, 'hong_dev')

  // Text memo
  const textMsg = extractTelegramMessage({
    update_id: 102,
    message: {
      message_id: 11,
      date: 1797336100,
      chat: { id: 987654321, type: 'private' },
      from: { id: 987654321, is_bot: false, first_name: 'Hong' },
      text: '스타벅스 아메리카노 4500원'
    }
  })
  assert.equal(textMsg?.kind, 'text')
  assert.equal(textMsg?.text, '스타벅스 아메리카노 4500원')

  // Photo selects largest photo size
  const photoMsg = extractTelegramMessage({
    update_id: 103,
    message: {
      message_id: 12,
      date: 1797336200,
      chat: { id: 987654321, type: 'private' },
      from: { id: 987654321, is_bot: false, first_name: 'Hong' },
      photo: [
        { file_id: 'small_id', width: 90, height: 90 },
        { file_id: 'large_id', width: 1280, height: 960 }
      ],
      caption: '저녁 산책'
    }
  })
  assert.equal(photoMsg?.kind, 'photo')
  assert.equal(photoMsg?.photoFileId, 'large_id')
  assert.equal(photoMsg?.text, '저녁 산책')

  // Location
  const locMsg = extractTelegramMessage({
    update_id: 104,
    message: {
      message_id: 13,
      date: 1797336300,
      chat: { id: 987654321, type: 'private' },
      from: { id: 987654321, is_bot: false, first_name: 'Hong' },
      location: { latitude: 37.5665, longitude: 126.978 }
    }
  })
  assert.equal(locMsg?.kind, 'location')
  assert.equal(locMsg?.location?.lat, 37.5665)
  assert.equal(locMsg?.location?.lng, 126.978)
})

test('apiAccess: every server/api handler outside the public list requires a session', () => {
  const apiRoot = fileURLToPath(new URL('../server/api/', import.meta.url))
  const routes = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      const rel = relative(apiRoot, full).replace(/\\/g, '/').replace(/\.ts$/, '')
      const match = rel.match(/^(.*?)(?:\.(get|post|put|patch|delete))?$/)
      const path = `/api/${match[1].replace(/(^|\/)index$/, '').replace(/\[\.\.\.\w+\]/, 'x/y').replace(/\[\w+\]/g, 'id')}`.replace(/\/$/, '')
      for (const method of match[2] ? [match[2].toUpperCase()] : ['GET', 'POST']) {
        routes.push(`${method} ${path}`)
      }
    }
  }
  walk(apiRoot)

  // 경로 검사 자체는 nuxtbase(isPublicApiRoute). 여기서는 공개 목록이 실제 핸들러와 맞고, 뜻밖의 공개 API 가 없는지 확인
  const publicRoutes = PUBLIC_API_ROUTES.flatMap(r => r.methods.map(m => `${m} ${r.path}`)).sort()
  assert.ok(publicRoutes.every(r => routes.includes(r)), 'public routes must match existing handlers')
  assert.ok(!routes.some(r => r.includes('/api/auth/') || r.includes('/api/_')), 'app must not add always-public routes')
  assert.deepEqual(publicRoutes, [
    'GET /api/health',
    'GET /api/sync/timeline-storage-presign',
    'GET /api/sync/whatsapp',
    'POST /api/hooks/sync',
    'POST /api/owntracks/push',
    'POST /api/sync/expense',
    'POST /api/sync/photo',
    'POST /api/sync/telegram',
    'POST /api/sync/timeline-storage',
    'POST /api/sync/whatsapp'
  ])
  assert.ok(routes.length > 60, `expected to scan all API routes, got ${routes.length}`)
})

test('dataScope: event visibility follows sharing rules', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE timeline_events (id TEXT PRIMARY KEY, user_id TEXT, device_id TEXT, source TEXT, is_shared INTEGER);
    CREATE TABLE member (organizationId TEXT, userId TEXT, role TEXT);
    CREATE TABLE user_devices (user_id TEXT, organization_id TEXT, device_id TEXT, tracker_id TEXT);
    INSERT INTO member VALUES ('org1', 'A', 'owner'), ('org1', 'B', 'member'), ('org2', 'C', 'owner');
    INSERT INTO user_devices VALUES ('A', NULL, 'phoneA', ''), ('B', 'org1', 'phoneB', 'TB'), ('C', 'org2', 'phoneC', 'TC');
    INSERT INTO timeline_events VALUES
      ('aVisit', 'A', NULL, 'owntracks', NULL), ('aChrome', 'A', NULL, 'chrome', NULL), ('aMemo', 'A', NULL, 'telegram', NULL),
      ('bVisit', 'B', NULL, 'timeline', NULL), ('bMemo', 'B', NULL, 'whatsapp', NULL), ('bCardShared', 'B', NULL, 'card', 1),
      ('bChromeShared', 'B', NULL, 'chrome', 1), ('bTrackVisit', NULL, 'tb', 'owntracks', NULL),
      ('cVisit', 'C', NULL, 'owntracks', NULL), ('cDevVisit', NULL, 'phoneC', 'owntracks', NULL),
      ('legacyVisit', NULL, NULL, 'timeline', NULL), ('legacyChrome', NULL, NULL, 'chrome', NULL);
  `)
  const visible = (scope) => {
    const cond = eventScopeCondition('e', scope)
    return db.prepare(`SELECT id FROM timeline_events e WHERE ${cond.sql} ORDER BY id`).all(...cond.args).map(r => r.id)
  }
  const base = { isAdmin: false, isOrgManager: false, canManageLegacy: false }

  // 본인 기록은 전부, 구성원 기록은 방문 기록 + 공유된 메모·지출만 (웹기록은 공유해도 제외)
  assert.deepEqual(
    visible({ ...base, userId: 'A', orgId: 'org1' }),
    ['aChrome', 'aMemo', 'aVisit', 'bCardShared', 'bTrackVisit', 'bVisit', 'legacyVisit']
  )
  // 다른 조직 기록은 보이지 않음
  assert.deepEqual(visible({ ...base, userId: 'C', orgId: 'org2' }), ['cDevVisit', 'cVisit', 'legacyVisit'])
  // 조직이 없으면 본인 기록만
  assert.deepEqual(visible({ ...base, userId: 'A', orgId: null }), ['aChrome', 'aMemo', 'aVisit'])
  // 시스템 관리자는 사용자·기기 미지정 레거시 기록 전부
  assert.deepEqual(
    visible({ ...base, userId: 'A', orgId: null, isAdmin: true }),
    ['aChrome', 'aMemo', 'aVisit', 'legacyChrome', 'legacyVisit']
  )
})

test('dataScope: only owners can modify events and photos', () => {
  const memberB = { userId: 'B', orgId: 'org1', isAdmin: false, isOrgManager: false, canManageLegacy: false }
  const ownerA = { userId: 'A', orgId: 'org1', isAdmin: false, isOrgManager: true, canManageLegacy: false }
  const devicesB = new Set(['phoneb', 'tb'])
  const none = new Set()

  assert.equal(canModifyEvent({ user_id: 'B' }, memberB, devicesB), true)
  assert.equal(canModifyEvent({ user_id: null, device_id: 'TB' }, memberB, devicesB), true)
  assert.equal(canModifyEvent({ user_id: 'A' }, memberB, devicesB), false)
  assert.equal(canModifyEvent({ user_id: null }, memberB, devicesB), false)
  // 조직 owner 도 구성원 기록은 수정 불가
  assert.equal(canModifyEvent({ user_id: 'B' }, ownerA, none), false)
  // 레거시(NULL) 기록은 canManageLegacy 일 때만
  assert.equal(canModifyEvent({ user_id: null }, ownerA, none), false)
  assert.equal(canModifyEvent({ user_id: null }, { ...ownerA, canManageLegacy: true }, none), true)

  // 사진: 소유자 본인만, 레거시 사진은 이벤트 수정 권한을 따름
  assert.equal(canModifyPhoto({ user_id: 'B' }, memberB, false), true)
  assert.equal(canModifyPhoto({ user_id: 'A' }, memberB, true), false)
  assert.equal(canModifyPhoto({ user_id: null }, memberB, true), true)
  assert.equal(canModifyPhoto({ user_id: null }, memberB, false), false)
})

test('journalStore: journals are private per user with legacy fallback for the legacy owner', async () => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`
    CREATE TABLE user (id TEXT PRIMARY KEY, admin_yn TEXT DEFAULT 'N', createdAt TEXT);
    CREATE TABLE journals (date TEXT PRIMARY KEY, title TEXT DEFAULT '', content TEXT DEFAULT '', weather TEXT DEFAULT 'sunny',
      mood TEXT DEFAULT 'good', tags TEXT DEFAULT '', user_id TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE user_journals (user_id TEXT NOT NULL, date TEXT NOT NULL, title TEXT DEFAULT '', content TEXT DEFAULT '',
      weather TEXT DEFAULT 'sunny', mood TEXT DEFAULT 'good', tags TEXT DEFAULT '', created_at TEXT, updated_at TEXT,
      PRIMARY KEY (user_id, date));
    CREATE TABLE journal_applied_events (user_id TEXT NOT NULL, event_id TEXT NOT NULL, journal_date TEXT NOT NULL,
      created_at TEXT, PRIMARY KEY (user_id, event_id));
    CREATE TABLE timeline_events (id TEXT PRIMARY KEY, user_id TEXT, is_applied INTEGER DEFAULT 0);
    INSERT INTO user VALUES ('member', 'N', '2026-01-01'), ('admin', 'Y', '2026-02-01');
    INSERT INTO journals (date, title, content) VALUES ('2026-12-01', '옛 일기', '레거시 본문'), ('2026-12-02', '', '');
  `)
  const db = {
    get: async (sql, args = []) => sqlite.prepare(sql).get(...args),
    all: async (sql, args = []) => sqlite.prepare(sql).all(...args),
    run: async (sql, args = []) => {
      const r = sqlite.prepare(sql).run(...args)
      return { changes: Number(r.changes) }
    }
  }

  const admin = await resolveJournalOwner(db, 'admin')
  const member = await resolveJournalOwner(db, 'member')
  // 레거시 소유자는 관리자 우선 (가입 순서보다 admin_yn 우선)
  assert.equal(admin.ownsLegacy, true)
  assert.equal(member.ownsLegacy, false)

  // 레거시 본문은 레거시 소유자에게만 보임
  assert.equal((await getJournal(db, admin, '2026-12-01'))?.content, '레거시 본문')
  assert.equal(await getJournal(db, member, '2026-12-01'), undefined)
  // 목록에는 내용 있는 레거시 일기만 포함 (빈 날짜 행 제외)
  assert.deepEqual((await listJournals(db, admin)).map(j => j.date), ['2026-12-01'])
  assert.deepEqual(await listJournals(db, member), [])

  // 같은 날짜에 각자 일기 작성 가능 (서로 덮어쓰지 않음)
  await saveJournal(db, member, '2026-12-01', { content: '구성원 일기' })
  await updateJournalContent(db, admin, '2026-12-01', c => `${c}\n추가`)
  assert.equal((await getJournal(db, member, '2026-12-01'))?.content, '구성원 일기')
  const adminJournal = await getJournal(db, admin, '2026-12-01')
  assert.equal(adminJournal?.content, '레거시 본문\n추가')
  assert.equal(adminJournal?.title, '옛 일기')

  // 반영 상태는 사용자별, 레거시 is_applied 는 기록 소유자에게만 유효
  sqlite.exec(`INSERT INTO timeline_events VALUES ('ev1', 'admin', 1), ('ev2', 'member', 0), ('ev3', NULL, 1)`)
  await markEventsApplied(db, 'member', [{ id: 'ev2', journal_date: '2026-12-01' }])
  const rows = () => sqlite.prepare('SELECT * FROM timeline_events ORDER BY id').all().map(r => ({ ...r }))
  const appliedFor = async owner => (await applyViewerAppliedState(db, owner, rows())).map(r => r.is_applied)
  assert.deepEqual(await appliedFor(admin), [1, 0, 1])
  assert.deepEqual(await appliedFor(member), [0, 1, 0])

  await unmarkEventsApplied(db, admin, ['ev1', 'ev2'])
  assert.deepEqual(await appliedFor(admin), [0, 0, 1])
  // 다른 사용자의 반영 기록과 기록 자체는 건드리지 않음
  assert.deepEqual(await appliedFor(member), [0, 1, 0])
  assert.equal(sqlite.prepare('SELECT is_applied FROM timeline_events WHERE id = \'ev2\'').get().is_applied, 0)
})

test('schemas: event inputs are coerced and validated', () => {
  const created = createEventSchema.parse({ journal_date: '2026-12-18', title: '  점심  ', amount: '12000', lat: '', lng: null })
  assert.equal(created.title, '점심')
  assert.equal(created.source, 'manual')
  assert.equal(created.amount, 12000)
  assert.equal(created.lat, null)
  assert.equal(created.lng, null)
  assert.equal(createEventSchema.safeParse({ journal_date: '2026/12/18', title: 'x' }).success, false)
  assert.equal(createEventSchema.safeParse({ journal_date: '2026-12-18', title: 'x', source: 'owntracks' }).success, false)
  assert.equal(createEventSchema.safeParse({ journal_date: '2026-12-18', title: 'x', lat: 91 }).success, false)

  // 부분 수정: 보내지 않은 필드는 undefined, amount 는 null 로 비우기 가능
  assert.deepEqual(updateEventSchema.parse({ amount: '' }), { amount: null })
  assert.equal(updateEventSchema.parse({}).amount, undefined)
  assert.equal(updateEventSchema.safeParse({ is_shared: 'yes' }).success, false)

  assert.deepEqual(eventIdsBodySchema.parse({ ids: ['a', 'a', '', 3, 'b'] }).ids, ['a', 'b'])
  assert.equal(eventIdsBodySchema.safeParse({ ids: ['', 1] }).success, false)
  assert.equal(updateEventLocationSchema.safeParse({ id: 'e1', lat: '37.5', lng: 'abc' }).success, false)
})

test('apiErrors: every code is translated in ko and en, and fetch errors expose the code', () => {
  for (const lang of ['ko', 'en']) {
    const messages = JSON.parse(readFileSync(new URL(`../i18n/locales/${lang}.json`, import.meta.url), 'utf8'))
    for (const code of API_ERROR_CODES) {
      assert.equal(typeof messages.apiErrors?.[code], 'string', `${lang}: apiErrors.${code} missing`)
    }
  }
  // $fetch FetchError: err.data 는 응답 본문, 그 안의 data 가 createError 의 data
  const fetchError = { data: { statusCode: 403, statusMessage: '...', data: { code: 'RECORD_NOT_OWNER' } } }
  assert.deepEqual(getApiErrorData(fetchError), { code: 'RECORD_NOT_OWNER', params: undefined })
  assert.equal(getApiErrorData({ data: { data: { code: 'NOT_A_CODE' } } }), null)
  assert.equal(getApiErrorData(new Error('x')), null)
})

test('placeImportParser: parses GeoJSON, JSON arrays, CSV and Google Maps URLs', () => {
  const geo = JSON.stringify({ features: [{ geometry: { coordinates: [127.01, 37.5] }, properties: { Title: '카페', Location: { Address: '서울' } } }] })
  assert.deepEqual(parsePlacesFile(geo), [{ title: '카페', address: '서울', lat: 37.5, lng: 127.01, source: 'google' }])
  assert.deepEqual(parsePlacesFile('[{"name":"집","py":"37.1","px":"127.2"}]'), [{ title: '집', address: '', lat: 37.1, lng: 127.2, source: 'import' }])
  assert.deepEqual(
    parsePlacesFile('﻿"회사",37.3,127.4,"판교"\n잘못된 줄\n'),
    [{ title: '회사', lat: 37.3, lng: 127.4, address: '판교', source: 'csv' }]
  )
  assert.throws(() => parsePlacesFile('{not json'))

  assert.deepEqual(
    parseGoogleMapsUrl('https://www.google.com/maps/place/Seoul+Station/@37.5547,126.9707,17z'),
    { title: 'Seoul Station', address: '', lat: 37.5547, lng: 126.9707, source: 'google' }
  )
  assert.equal(parseGoogleMapsUrl('https://maps.google.com/?q=37.1,127.2')?.lat, 37.1)
  assert.equal(parseGoogleMapsUrl('https://maps.google.com/'), null)
})

test('gps: cleaning, spike removal, visit/activity clustering and device matching', () => {
  const at = (min, lat, lng, extra = {}) => ({ id: min, source: 'owntracks', timestamp: new Date(Date.UTC(2026, 0, 1, 0, min)).toISOString(), lat, lng, ...extra })
  const cleaned = cleanGpsPoints([at(2, 37.5, 127), at(1, 37.5, 127), at(3, 0, 0), at(4, 37.5, 127, { accuracy: 900 })])
  assert.deepEqual(cleaned.map(p => p.id), [1, 2])

  // 1→2(약 1.1km 튐)→3(원위치): 2 제거
  assert.deepEqual(removeGpsSpikes([at(1, 37.5, 127), at(2, 37.51, 127), at(3, 37.5, 127)]).map(p => p.id), [1, 3])

  // 머무름(1,2) → 이동(3,4) → 멈춤(5,6)
  const segs = clusterGpsSegments([
    at(1, 37.5, 127), at(2, 37.5002, 127),
    at(3, 37.505, 127), at(4, 37.51, 127),
    at(5, 37.5101, 127), at(6, 37.5102, 127)
  ])
  assert.deepEqual(segs.map(s => [s.type, s.points.map(p => p.id)]), [
    ['visit', [1, 2]], ['activity', [2, 3, 4]], ['visit', [5, 6]]
  ])

  const identity = extractPointIdentity({ device_id: null, raw_json: JSON.stringify({ topic: 'owntracks/Mom/phone', tid: 'mo' }) })
  assert.deepEqual(identity, { username: 'Mom', deviceId: 'phone', trackerId: 'mo' })
  const devices = [
    { id: 'tid', tracker_id: 'MO' },
    { id: 'dev', device_id: 'PHONE' },
    { id: 'both', owntracks_username: 'mom', device_id: 'phone' }
  ]
  assert.equal(findMatchingDevice(identity, devices)?.id, 'both')
  assert.equal(findMatchingDevice({ username: '', deviceId: '', trackerId: 'mo' }, devices)?.id, 'tid')
  assert.equal(findMatchingDevice({ username: 'x', deviceId: '', trackerId: '' }, devices), null)

  // 저장된 중계기 토큰은 저장된 주소로만
  const stored = { storedUrl: 'https://relay.example', storedToken: 'secret' }
  assert.deepEqual(resolveRelayTarget({ ...stored, requestUrl: '', requestToken: '' }), { url: 'https://relay.example', token: 'secret' })
  assert.deepEqual(resolveRelayTarget({ ...stored, requestUrl: 'https://evil.example', requestToken: '' }), { url: 'https://evil.example', token: '' })
  assert.deepEqual(resolveRelayTarget({ ...stored, requestUrl: 'https://evil.example', requestToken: 'mine' }), { url: 'https://evil.example', token: 'mine' })
})

test('device ingest token: owner comes from the token, unmatched points stay unassigned', () => {
  const token = generateDeviceIngestToken()
  assert.ok(looksLikeDeviceToken(token))
  assert.equal(looksLikeDeviceToken('dv_short'), false)
  assert.equal(looksLikeDeviceToken('a'.repeat(51)), false)

  const devices = [
    { id: 'd-mom', user_id: 'mom', owntracks_username: 'mom', device_id: 'phone', tracker_id: 'MO' },
    { id: 'd-dad', user_id: 'dad', owntracks_username: 'dad', device_id: 'phone', tracker_id: 'DA' }
  ]
  // 기기 토큰 수신: 휴대폰이 'mom' 이라고 보내도 토큰의 기기(dad)로 확정
  const spoofed = { username: 'mom', deviceId: 'phone', trackerId: 'MO' }
  assert.deepEqual(resolvePointOwner({ user_id: 'dad', user_device_id: 'd-dad' }, spoofed, devices), { device: devices[1], userId: 'dad' })
  // 기기가 삭제됐어도 소유자는 유지
  assert.deepEqual(resolvePointOwner({ user_id: 'dad', user_device_id: 'gone' }, spoofed, devices), { device: null, userId: 'dad' })
  // 공용 토큰 수신: 이름으로 매칭, 실패하면 null (동기화한 사람에게 붙이지 않음)
  assert.equal(resolvePointOwner({}, spoofed, devices)?.userId, 'mom')
  assert.equal(resolvePointOwner({}, { username: 'kid', deviceId: 'tab', trackerId: 'KI' }, devices), null)
})

test('journal visibility: per-user diary rules for own and family records', () => {
  const base = { id: 'e1', title: '카페', timestamp: '2026-12-18T10:00:00', is_hidden: 0, is_applied: 0 }
  // 내 메모·지출: 항상 표시 / 가족이 공유한 메모: 내가 반영했을 때만
  assert.equal(isEventVisibleInJournal({ ...base, source: 'manual', can_modify: true }, ''), true)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'card', can_modify: false }, ''), false)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'card', can_modify: false, is_applied: 1 }, ''), true)
  // 방문: 반영했거나 본문에 ID가 있을 때
  assert.equal(isEventVisibleInJournal({ ...base, source: 'owntracks', can_modify: false }, ''), false)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'owntracks', can_modify: false, is_applied: 1 }, ''), true)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'owntracks' }, 'x <!-- id:e1 -->'), true)
  // 소유자가 숨겨도 내가 반영한 항목은 내 일기에 유지
  assert.equal(isEventVisibleInJournal({ ...base, source: 'owntracks', is_hidden: 1, is_applied: 1 }, ''), true)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'manual', can_modify: true, is_hidden: 1 }, ''), false)
})

test('node link: messages and card records attach to the right visit node', () => {
  const visit = (id, title, start, end, user = 'me') => ({
    id, title, journal_date: '2026-12-16', timestamp: start, user_id: user,
    metadata_json: JSON.stringify({ endTime: end })
  })
  const nodes = [
    visit('home', '우리집', '2026-12-16T05:20:00', '2026-12-16T11:05:00'),
    visit('cafe', '스타벅스 고잔점', '2026-12-16T13:30:00', '2026-12-16T14:20:00'),
    visit('saesol', '새솔동 일대', '2026-12-16T15:00:00', '2026-12-16T15:10:00'),
    { id: 'bus', title: '이동', journal_date: '2026-12-16', timestamp: '2026-12-16T13:00:00', user_id: 'me', metadata_json: JSON.stringify({ activityType: 'IN_BUS' }) },
    visit('family', '스타벅스 고잔점', '2026-12-16T13:30:00', '2026-12-16T14:20:00', 'mom')
  ]
  const item = (title, ts, extra = {}) => ({ journal_date: '2026-12-16', timestamp: ts, title, user_id: 'me', ...extra })

  // 이름이 본문에 있으면 시간이 멀어도 그 장소 (공백 무시)
  assert.deepEqual(matchItemToNode(nodes, item('스타벅스고잔점 5,800원', '2026-12-16T18:00:00')), { nodeId: 'cafe', reason: 'name' })
  // '일대' 접미어는 빼고 비교
  assert.deepEqual(matchItemToNode(nodes, item('새솔동 산책 메모', '2026-12-16T20:00:00')), { nodeId: 'saesol', reason: 'name' })
  // 이름이 없으면 체류 시간대 (앞뒤 30분)
  assert.deepEqual(matchItemToNode(nodes, item('김밥천국', '2026-12-16T14:40:00')), { nodeId: 'cafe', reason: 'time' })
  assert.equal(matchItemToNode(nodes, item('김밥천국', '2026-12-16T22:00:00')), null)
  // 다른 날짜 · 다른 소유자 노드에는 붙지 않음, 이동 노드 제외
  assert.equal(matchItemToNode(nodes, item('스타벅스 고잔점', '2026-12-17T13:40:00', { journal_date: '2026-12-17' })), null)
  assert.equal(matchItemToNode(nodes, item('메모', '2026-12-16T13:40:00', { user_id: 'kid' })), null)
  assert.equal(matchItemToNode(nodes, item('버스 안 메모', '2026-12-16T13:01:00'))?.nodeId === 'bus', false)
  // 한 글자 이름은 이름 매칭에서 제외
  assert.deepEqual(nodeNameKeys({ title: '집' }), [])
})

test('place tag: [place] memo and @place split the place from the memo', () => {
  assert.deepEqual(parsePlaceTag('[스타벅스 강남점] 커피 한잔'), { place: '스타벅스 강남점', text: '커피 한잔' })
  assert.deepEqual(parsePlaceTag('[우리집]'), { place: '우리집', text: '우리집' })
  // @장소 는 어디에나
  assert.deepEqual(parsePlaceTag('커피 한잔 @스타벅스'), { place: '스타벅스', text: '커피 한잔' })
  assert.deepEqual(parsePlaceTag('@우리집 저녁 먹음'), { place: '우리집', text: '저녁 먹음' })
  assert.deepEqual(parsePlaceTag('오늘 @회사 회의'), { place: '회사', text: '오늘 회의' })
  assert.deepEqual(parsePlaceTag('도착 @우리집.'), { place: '우리집', text: '도착' })
  // / · # · 이메일 · 중간 괄호는 장소가 아님
  assert.deepEqual(parsePlaceTag('/우리집 저녁'), { place: null, text: '/우리집 저녁' })
  assert.deepEqual(parsePlaceTag('#일기 오늘'), { place: null, text: '#일기 오늘' })
  assert.deepEqual(parsePlaceTag('메일 user@example.com 확인'), { place: null, text: '메일 user@example.com 확인' })
  assert.deepEqual(parsePlaceTag('오늘 [메모] 중간 괄호'), { place: null, text: '오늘 [메모] 중간 괄호' })
})

test('node link: place hint wins over time, and partial names match', () => {
  const visit = (id, title, start, end) => ({
    id, title, journal_date: '2026-12-18', timestamp: start, user_id: 'me',
    metadata_json: JSON.stringify({ endTime: end })
  })
  const nodes = [
    visit('home', '우리집', '2026-12-18T02:11:00', '2026-12-18T09:00:00'),
    visit('cafe', '스타벅스 강남점', '2026-12-18T15:00:00', '2026-12-18T16:00:00')
  ]
  const at = (title, placeHint, ts = '2026-12-18T15:20:00') => matchItemToNode(nodes, { journal_date: '2026-12-18', timestamp: ts, title, user_id: 'me', placeHint })
  // 시간은 카페지만 장소 표시가 우리집이면 우리집
  assert.deepEqual(at('저녁 메뉴 고민', '우리집'), { nodeId: 'home', reason: 'place' })
  // 장소 표시가 노드 이름의 일부여도 연결
  assert.deepEqual(at('커피', '스타벅스', '2026-12-18T20:00:00'), { nodeId: 'cafe', reason: 'place' })
  // 저장 전 제목에 남은 태그도 인식
  assert.deepEqual(at('[우리집] 빨래', null), { nodeId: 'home', reason: 'place' })
  assert.deepEqual(at('빨래 @우리집', null), { nodeId: 'home', reason: 'place' })
  // 맞는 장소가 없으면 시간 규칙으로
  assert.deepEqual(at('메모', '회사'), { nodeId: 'cafe', reason: 'time' })
})

test('refiner: merged visits keep the merged node ids for linked records', () => {
  const row = (id, ts) => ({
    id, journal_date: '2026-12-18', timestamp: ts, source: 'owntracks', category: 'location',
    title: '우리집', lat: 37.5, lng: 127.0, user_id: 'me',
    metadata_json: JSON.stringify({ endTime: ts, durationMinutes: 1 })
  })
  const refined = refineTimelineEvents([row('a', '2026-12-18T02:11:00'), row('b', '2026-12-18T02:21:00')])
  const visits = refined.filter(e => !e.is_activity)
  assert.equal(visits.length, 1)
  assert.deepEqual(visits[0].merged_node_ids, ['b'])
})

test('journal: linked messages and card records nest under their place line', () => {
  const home = { id: 'home', timestamp: '2026-12-18T02:11:00', source: 'owntracks', category: 'location', title: '우리집' }
  const cafe = { id: 'cafe', timestamp: '2026-12-18T15:00:00', source: 'owntracks', category: 'location', title: '카페' }
  const memo = { id: 'memo', timestamp: '2026-12-18T18:08:00', source: 'telegram', category: 'memo', title: '빨래' }
  const card = { id: 'card', timestamp: '2026-12-18T09:30:00', source: 'card', category: 'expense', title: '편의점', amount: 3000 }
  const links = new Map([['memo', 'home'], ['card', 'home']])

  let content = appendEventLinesToJournalContent('오늘 일기', [home, memo, cafe, card].map(formatJournalEventLine).join(''))
  content = nestLinkedEventLines(content, links)
  const lines = content.split('\n')
  const homeIdx = lines.findIndex(l => l.includes('id:home'))
  // 장소 바로 아래에 시간순으로 들여쓰기
  assert.match(lines[homeIdx + 1], /^ {2}- \*\*\[09:30\]\*\* 💳/)
  assert.match(lines[homeIdx + 2], /^ {2}- \*\*\[18:08\]\*\* •/)
  assert.match(lines[homeIdx + 3], /id:cafe/)
  assert.ok(content.startsWith('오늘 일기'))
  // 다시 실행해도 그대로
  assert.equal(nestLinkedEventLines(content, links), content)

  // 장소가 본문에 없으면 그대로 둠
  const onlyMemo = appendEventLinesToJournalContent('', formatJournalEventLine(memo))
  assert.equal(nestLinkedEventLines(onlyMemo, links), onlyMemo)

  // 장소를 반영 취소하면 연결 기록은 남고 한 단계 내어 씀
  const removed = removeEventsFromJournalContent(content, [home])
  assert.ok(!removed.includes('id:home'))
  assert.match(removed, /^- \*\*\[09:30\]\*\* 💳.*id:card/m)
  assert.match(removed, /^- \*\*\[18:08\]\*\*.*id:memo/m)
  // 연결 기록만 반영 취소
  const memoRemoved = removeEventsFromJournalContent(content, [memo])
  assert.ok(!memoRemoved.includes('id:memo'))
  assert.match(memoRemoved, /^ {2}- .*id:card/m)
})

test('shared text: detects AI service and merges title/text/url without duplicates', async () => {
  const { detectShareKind, composeSharedText, sharedTitleFrom } = await import('../shared/utils/sharedText.ts')
  assert.equal(detectShareKind('', 'https://claude.ai/chat/abc'), 'claude')
  assert.equal(detectShareKind('답변 https://chatgpt.com/share/x'), 'chatgpt')
  assert.equal(detectShareKind('', 'https://gemini.google.com/app/1'), 'gemini')
  assert.equal(detectShareKind('그냥 메모', 'https://notclaude.ai.example.com'), 'memo')
  assert.equal(composeSharedText('제목', '제목 본문 https://a.b/c', 'https://a.b/c'), '제목 본문 https://a.b/c')
  assert.equal(composeSharedText('제목', '본문', 'https://a.b'), '제목\n\n본문\n\nhttps://a.b')
  assert.equal(composeSharedText('Claude', '본문'), '본문')
  assert.equal(sharedTitleFrom('https://a.b\n  첫 줄 내용\n둘째'), '첫 줄 내용')
  assert.equal(sharedTitleFrom('가'.repeat(100), 10).length, 10)
})

test('AI 기록: 서비스 · 가져온 곳 판별', async () => {
  const { detectShareKind } = await import('../shared/utils/sharedText.ts')
  assert.equal(detectAiService({ category: 'ai-claude' }), 'claude')
  assert.equal(detectAiService({ category: 'browse', description: 'https://chatgpt.com/c/123' }), 'chatgpt')
  assert.equal(detectAiService({ category: 'memo', description: '링크 https://share.gemini.google/abc' }), 'gemini')
  assert.equal(detectAiService({ category: 'memo', description: '그냥 메모' }), null)
  assert.equal(detectAiOrigin({ source: 'chrome', category: 'browse' }), 'web')
  assert.equal(detectAiOrigin({ source: 'telegram' }), 'message')
  assert.equal(detectAiOrigin({ source: 'manual', category: 'ai-gemini' }), 'share')
  assert.equal(detectShareKind('', 'https://share.gemini.google/abc'), 'gemini')
  // NULL 컬럼에서도 NOT 조건이 행을 빼지 않도록 COALESCE
  assert.match(aiEventCondition('e'), /COALESCE\(e\.category, ''\) LIKE 'ai-%'/)
})

test('AI 기록: 질문 · 답변 나누기', () => {
  // 앱 공유: 본문 첫 줄로 만든 제목은 질문이 아님
  const shared = parseAiConversation({
    title: '네, 자동화는 가능합니다. 다만…',
    description: 'https://share.gemini.google/abc\n\n네, 자동화는 가능합니다. 다만 방식이 다릅니다.'
  })
  assert.equal(shared.hasQuestion, false)
  assert.deepEqual(shared.links, ['https://share.gemini.google/abc'])
  assert.deepEqual(shared.turns, [{ role: 'answer', text: '네, 자동화는 가능합니다. 다만 방식이 다릅니다.' }])

  // 사용자가 적은 제목(수정한 표시명 포함)은 질문
  const titled = parseAiConversation({ title: '자동', customTitle: '내보내기 되나?', description: '됩니다' })
  assert.deepEqual(titled.turns.map(turn => turn.role), ['question', 'answer'])
  assert.equal(titled.turns[0].text, '내보내기 되나?')

  // 대화 통째 복사: 줄 맨 앞 표시로 나눔
  const copied = parseAiConversation({ description: 'You said:\n질문1\nChatGPT said:\n답1\n둘째 줄\n나의 말: 질문2\n답변: 답2' })
  assert.deepEqual(copied.turns, [
    { role: 'question', text: '질문1' },
    { role: 'answer', text: '답1\n둘째 줄' },
    { role: 'question', text: '질문2' },
    { role: 'answer', text: '답2' }
  ])
})

test('AI 내보내기: zip 읽기 (deflate · UTF-8 이름 · 거르기)', async () => {
  const zip = buildZipBuffer([
    { filename: 'conversations.json', content: '[{"name":"한글 대화"}]' },
    { filename: 'users.json', content: '{}' }
  ])
  const entries = await readZipTextEntries(zip, name => name.startsWith('conv'))
  assert.deepEqual(entries, [{ name: 'conversations.json', text: '[{"name":"한글 대화"}]' }])
  await assert.rejects(readZipTextEntries(new Uint8Array([1, 2, 3])), /zip_invalid/)
})

test('AI 내보내기: Claude · ChatGPT 대화 → 날짜별 기록', () => {
  const claude = [{
    uuid: 'c-1',
    name: 'Nuxt 질문',
    created_at: '2026-12-17T14:00:00Z',
    chat_messages: [
      { sender: 'human', created_at: '2026-12-17T14:00:00Z', text: '', content: [{ type: 'text', text: '질문 하나' }], attachments: [{ file_name: 'a.txt' }] },
      { sender: 'assistant', created_at: '2026-12-17T14:01:00Z', content: [{ type: 'thinking', thinking: '...' }, { type: 'text', text: 'A: 답변 하나\nhttps://nuxt.com' }] },
      // KST 로는 다음 날(12-18 09:30) → 다른 기록
      // 검색한 답변: 도구 사이 글은 빼고 마지막 도구 뒤 글만
      { sender: 'human', created_at: '2026-12-17T14:02:00Z', text: '찾아줘' },
      { sender: 'assistant', created_at: '2026-12-17T14:03:00Z', content: [{ type: 'text', text: '찾아보겠습니다.' }, { type: 'tool_use', name: 'web_search' }, { type: 'tool_result', content: [] }, { type: 'text', text: '더 찾아봅니다.' }, { type: 'tool_use', name: 'web_search' }, { type: 'tool_result', content: [] }, { type: 'text', text: '찾은 결과입니다.' }] },
      { sender: 'human', created_at: '2026-12-18T00:30:00Z', text: '질문 둘' },
      // 그림 블록 자리 안내문은 지움
      { sender: 'assistant', created_at: '2026-12-18T00:31:00Z', text: '\n```\nThis block is not supported on your current device yet.\n```\n\n답변 둘' }
    ]
  }]
  const chatgpt = [{
    id: 'g-1',
    title: 'GPT 대화',
    create_time: 1797500000,
    current_node: 'n3',
    mapping: {
      root: { id: 'root', parent: null, message: null },
      n1: { id: 'n1', parent: 'root', message: { author: { role: 'user' }, create_time: 1797500000, content: { content_type: 'text', parts: ['물어봄'] } } },
      // 다시 생성해서 버려진 답변 갈래
      old: { id: 'old', parent: 'n1', message: { author: { role: 'assistant' }, create_time: 1797500001, content: { content_type: 'text', parts: ['버린 답'] } } },
      n2: { id: 'n2', parent: 'n1', message: { author: { role: 'tool' }, create_time: 1797500002, content: { content_type: 'code', text: 'x' } } },
      n3: { id: 'n3', parent: 'n2', message: { author: { role: 'assistant' }, create_time: 1797500003, content: { content_type: 'text', parts: ['최종 답'] } } }
    }
  }]

  const records = toAiExportRecords([...parseAiExportJson(claude), ...parseAiExportJson({ conversations: chatgpt })])
  assert.deepEqual(records.map(r => [r.service, r.date, r.questionCount, r.answerCount]), [
    ['chatgpt', '2026-12-17', 1, 1],
    ['claude', '2026-12-17', 2, 2],
    ['claude', '2026-12-18', 1, 1]
  ])

  const first = records.find(r => r.key === 'claude:c-1:2026-12-17')
  assert.equal(first.timestamp, '2026-12-17T23:00:00')
  assert.equal(first.title, 'Nuxt 질문')
  assert.ok(first.description.startsWith('https://claude.ai/chat/c-1\n\n[Q]\n질문 하나\n\n📎 a.txt'))
  assert.ok(!first.description.includes('...'))

  // 본문 안의 "A:" 줄 · 주소는 그대로, 원본 주소만 링크로
  const parsed = parseAiConversation({ title: first.title, description: first.description })
  assert.deepEqual(parsed.links, ['https://claude.ai/chat/c-1'])
  assert.deepEqual(parsed.turns.map(t => t.role), ['question', 'answer', 'question', 'answer'])
  assert.equal(parsed.turns[3].text, '찾은 결과입니다.')
  assert.equal(parsed.turns[1].text, 'A: 답변 하나\nhttps://nuxt.com')

  const gpt = records.find(r => r.service === 'chatgpt')
  assert.ok(gpt.description.includes('최종 답') && !gpt.description.includes('버린 답') && !gpt.description.includes('[A]\nx'))

  assert.ok(records.find(r => r.date === '2026-12-18').description.endsWith('[A]\n답변 둘'))

  // 모르는 형식은 무시
  assert.deepEqual(parseAiExportJson({ hello: 1 }), [])

  // 목록 미리보기: 주소 · 표시 없이 첫 질문
  assert.equal(aiPreviewText(first.description), '질문 하나 📎 a.txt')
  assert.equal(aiPreviewText('https://share.gemini.google/x\n\n답만 옴'), '답만 옴')

  const chunks = chunkAiExportRecords(records, 10, 200)
  assert.equal(chunks.length, 3)
})

test('AI 기록 일기 반영 줄: 본문 대신 제목 + 원본 주소', () => {
  const line = formatJournalEventLine({
    id: 'e1',
    timestamp: '2026-12-18T09:30:00',
    source: 'ai',
    category: 'ai-claude',
    title: 'Nuxt 질문',
    description: 'https://claude.ai/chat/c-1\n\n[Q]\n긴 대화...'
  })
  assert.equal(line, '- **[09:30]** 🤖 [Nuxt 질문](https://claude.ai/chat/c-1) <!-- id:e1 -->\n')
})

test('gps: late points fix existing visits/trips instead of duplicating them', () => {
  const at = (min, lat) => ({ id: min, source: 'owntracks', timestamp: new Date(Date.UTC(2026, 0, 1, 1, min)).toISOString(), lat, lng: 127 })
  const kst = min => `2026-01-01T${String(10 + Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`
  const visit = (id, from, to, lat, pointCount, extra = {}) => parseStoredGpsEvent({
    id, timestamp: kst(from), lat, lng: 127, metadata_json: JSON.stringify({ semanticType: 'VISIT', startTime: kst(from), endTime: kst(to), pointCount }), ...extra
  })
  const trip = (id, from, to, count) => parseStoredGpsEvent({
    id, timestamp: kst(from), lat: 37.5, lng: 127, metadata_json: JSON.stringify({ activityType: 'WALKING', startTime: kst(from), endTime: kst(to), simplifiedRawPath: Array(count).fill([37.5, 127]) })
  })
  const plan = (points, stored, lateIds) =>
    planGpsEventChanges(clusterGpsSegments(points), stored, points, p => lateIds.includes(p.id))
  const summary = changes => changes.map(c => c.kind === 'insert'
    ? ['insert', c.segment.type, c.segment.points.map(p => p.id)]
    : [c.kind, c.id, c.points ? c.points.map(p => p.id) : [(c.startMs - Date.UTC(2026, 0, 1, 1)) / 60000, (c.endMs - Date.UTC(2026, 0, 1, 1)) / 60000]])

  // 이동 중간 좌표가 늦게 도착: 기존 이동의 경로만 채움
  const tripPoints = [at(0, 37.5), at(10, 37.5), at(15, 37.52), at(20, 37.54), at(30, 37.5401)]
  const tripStored = [visit('home', 0, 10, 37.5, 2), trip('trip', 10, 20, 2), visit('work', 30, 30, 37.5401, 1)]
  assert.deepEqual(summary(plan(tripPoints, tripStored, [15])), [['activity-path', 'trip', [10, 15, 20]]])
  // 새 좌표도 바뀐 것도 없으면 아무것도 하지 않음 (다시 동기화해도 중복 없음)
  const full = [tripStored[0], trip('trip', 10, 20, 3), tripStored[2]]
  assert.deepEqual(plan(tripPoints, full, tripPoints.map(p => p.id)), [])

  // 이어지는 체류는 같은 방문을 늘림
  assert.deepEqual(summary(plan([at(0, 37.5), at(10, 37.5), at(40, 37.5)], [visit('home', 0, 10, 37.5, 2)], [40])), [['visit-time', 'home', [0, 40]]])

  // 집에 계속 있던 것으로 저장됐는데 중간 외출이 늦게 도착: 방문을 나누고 외출을 추가
  const split = [at(0, 37.5), at(10, 37.5), at(20, 37.52), at(25, 37.5201), at(40, 37.5), at(50, 37.5)]
  assert.deepEqual(summary(plan(split, [visit('home', 0, 50, 37.5, 4)], [20, 25])), [
    ['visit-time', 'home', [0, 10]],
    ['insert', 'activity', [10, 20]],
    ['insert', 'visit', [25]],
    ['insert', 'activity', [25, 40]],
    ['insert', 'visit', [50]]
  ])

  // 원래 좌표가 DB 에 다 없는 기록(중계기)은 줄이지 않고, 지운 기록은 되살리지 않음
  assert.deepEqual(plan([at(0, 37.5), at(10, 37.5)], [visit('relay', 0, 50, 37.5, 9)], [10]), [])
  assert.deepEqual(summary(plan(tripPoints, [tripStored[0], tripStored[2]], [30])), [])

  // 사용자가 시각을 고친 방문은 시작을 바꾸지 않음
  const edited = visit('edited', 5, 10, 37.5, 2, { timestamp: kst(7) })
  assert.equal(edited.timeEdited, true)
  assert.deepEqual(summary(plan([at(0, 37.5), at(5, 37.5), at(10, 37.5), at(20, 37.5)], [edited], [0, 20])), [['visit-time', 'edited', [5, 20]]])
})

test('sync webhook: decides what to sync from the query, then the file path, else everything', () => {
  const all = ['gps', 'timeline', 'photos']
  assert.deepEqual(resolveSyncWebhookSources(undefined, null), all)
  assert.deepEqual(resolveSyncWebhookSources('all', null), all)
  assert.deepEqual(resolveSyncWebhookSources('photos, GPS', null), ['gps', 'photos'])
  assert.equal(resolveSyncWebhookSources('photos,nope', null), null)
  assert.deepEqual(resolveSyncWebhookSources(undefined, { object: { key: 'photos/u/1/a.JPG' } }), ['photos'])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { Records: [{ s3: { object: { key: 'timeline/1/latest.json' } } }] }), ['timeline'])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { source: 'someapp', hello: 1 }), all)
  assert.deepEqual(resolveSyncWebhookSources('gps', { key: 'a.jpg' }), ['gps'])
  assert.deepEqual(parsePendingSources('photos,gps,photos,x,'), ['gps', 'photos'])
  assert.deepEqual(parsePendingSources(null), [])

  for (const body of [{ test: true }, { event: 'test' }, { type: 'webhook.test' }, { Event: 's3:TestEvent' }, { event_type: 'test_notification' }, { type: 'PING' }]) {
    assert.equal(isTestNotification(undefined, undefined, body), true, JSON.stringify(body))
  }
  assert.equal(isTestNotification('1', undefined, null), true)
  assert.equal(isTestNotification(undefined, 'ping', {}), true)
  // 빈 본문·일반 이벤트는 실제 알림
  for (const body of [null, 'test', {}, { event: 'file.created' }, { type: 'latest' }, { event: 'contest' }, { event: 'shipping' }, { test: false }, { event: { type: 'test' } }]) {
    assert.equal(isTestNotification(undefined, undefined, body), false, JSON.stringify(body))
  }
})

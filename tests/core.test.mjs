import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateRawSync } from 'node:zlib'

import {
  AUTO_REFLECTED_SECTION_HEADER,
  appendEventLinesToJournalContent,
  formatJournalEventLine,
  insertLinkedEventLines,
  nestLinkedEventLines,
  removeEventsFromJournalContent,
  stripLocationAddresses,
  renameEventLine,
  moveLinkedEventLine,
  movePlacePhotoLine,
  withEditedHeadings
} from '../server/utils/journalSync.ts'
import { buildGpsTrack, fastestPoint, speedBandOf, summarizeMoves } from '../shared/utils/gpsTrack.ts'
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
import { detectImageMimeFromMagicBytes, extractExifFromJpeg } from '../server/utils/exifParser.ts'
import { getS3ObjectReadUrl, presignS3Url } from '../server/utils/s3Client.ts'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { detectAiOrigin, detectAiService } from '../shared/utils/aiService.ts'
import { aiPreviewText, parseAiConversation } from '../shared/utils/aiConversation.ts'
import { aiEventCondition } from '../server/utils/aiEvents.ts'
import { chunkAiExportRecords, parseAiExportJson, toAiExportRecords } from '../shared/utils/aiExport.ts'
import { readZipTextEntries } from '../shared/utils/zipReader.ts'
import { buildPlaceFile, isAppPlaceFile, mergePlaceFile, parsePlaceFile } from '../shared/utils/placeSync.ts'
import { isTestNotification, parsePendingSources, resolveSyncWebhookSources } from '../server/utils/syncWebhookSources.ts'
import { PUBLIC_API_ROUTES } from '../shared/utils/publicApiRoutes.ts'
import { fromEditorMarkdown, toEditorMarkdown } from '../shared/utils/editorMarkdown.ts'
import { buildJournalMarkdown, findAppPhotoIds, relativeStorageLink, toRelativePhotoLinks, classifyMemoObjectKey, collapseNestedFolders, datedMarkdownKey, extractMemoSubfolder, isOwnedByFolderKind, joinStorageFolder, joinStorageFolderList, matchStorageFolderKind, normalizeStorageEndpoint, normalizeStorageFolder, parseDraftMarkdown, parseTrackJsonl, parseMemoJsonl, resolveMemoAttachmentKey, toStoredMemo } from '../shared/utils/storageFolders.ts'
import { parseExpenseFromStoredMemo } from '../shared/utils/memoExpenseParser.ts'
import { openSecret, sealSecret } from '../server/utils/secretBox.ts'
import { canModifyEvent, canModifyPhoto, eventScopeCondition } from '../server/utils/dataScopeRules.ts'
import { DatabaseSync } from 'node:sqlite'
import { COMMON_SCHEMA_SQL, COMMON_TABLE_MARKERS, COMMON_TABLES } from '../server/utils/commonSchema.ts'
import { resolveAppMessageSource } from '../shared/utils/eventSources.ts'
import { isEventVisibleInJournal } from '../server/utils/journalVisibility.ts'
import { findSameVisit, parseTraceJsonl, parseTraceKey, traceActivityType } from '../shared/utils/trace.ts'
import { formatExportPoints, resolveExportRange, zonedStartOfDay } from '../shared/utils/exportData.ts'
import { isInVworldRegion, osmTileUrl, parseMapBase, usesVworldTile, vworldTileUrl } from '../app/utils/mapLayers.ts'
import { ATTRACTION_ICONS, parseHiddenGroups, parseMapOverlays, placesNearRoutes, usesWmsTile, vworldWmsTileUrl } from '../app/utils/mapOverlays.ts'
import { handleMcpBody, McpToolError, toolText } from '../shared/utils/mcpProtocol.ts'
import { cleanGpsPoints, clusterGpsSegments, removeGpsSpikes } from '../server/utils/gpsSegments.ts'
import { parseStoredGpsEvent, planGpsEventChanges } from '../server/utils/gpsReconcile.ts'
import { parseGoogleMapsUrl, parsePlacesFile } from '../server/utils/placeImportParser.ts'
import { API_ERROR_CODES, getApiErrorData } from '../shared/utils/apiErrors.ts'
import {
  createEventSchema,
  eventIdsBodySchema,
  updateEventSchema
} from '../shared/schemas/events.ts'
import {
  applyViewerAppliedState,
  getJournal,
  listJournals,
  markEventsApplied,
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
  kstToMs,
  normalizeKstTimestamp,
  toKstIso,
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
    source: 'gps_tracker',
    category: 'location',
    title: '교보문고',
    description: '강남대로',
    nodeNumber: 2,
    photos: [{ id: 'p-1', alt: '서점 입구' }]
  })
  const appended = appendEventLinesToJournalContent(cleaned, addedLine)
  assert.ok(!appended.includes('<!-- id:'))
  // 장소는 아이콘·ID 마커 없이 H2 (`## {node}. {장소} [{시간}]`) + 연결 사진 MD
  assert.equal(
    addedLine,
    '## 2. 교보문고 [18:00]\n![서점 입구](/api/photos/p-1)\n'
  )
  // 반영 취소 시 장소 H2 와 바로 아래 사진 MD 줄이 함께 제거됨
  const afterRemoveNew = removeEventsFromJournalContent(appended, [
    { id: 'evt-3', timestamp: '2026-12-07T18:00:00', title: '교보문고' }
  ])
  assert.ok(!afterRemoveNew.includes('교보문고'))
  assert.ok(!afterRemoveNew.includes('/api/photos/p-1'))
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
      source: 'gps_tracker',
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
      source: 'gps_tracker',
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
      source: 'google',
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
      source: 'gps_tracker',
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
      source: 'gps_tracker',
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
      source: 'gps_tracker',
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
      source: 'gps_tracker',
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
      source: 'gps_tracker',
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
      source: 'google',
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
      source: 'google',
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
      source: 'google',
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
    'GET /api/export',
    'GET /api/export/locations',
    'GET /api/health',
    'GET /api/mcp',
    'POST /api/hooks/sync',
    'POST /api/mcp'
  ])
  assert.ok(routes.length > 50, `expected to scan all API routes, got ${routes.length}`)
})

test('dataScope: event visibility follows sharing rules', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE timeline_events (id TEXT PRIMARY KEY, user_id TEXT, device_id TEXT, source TEXT, is_shared INTEGER, journal_date TEXT DEFAULT '2026-12-30');
    CREATE TABLE trace_days (user_id TEXT, journal_date TEXT, device_id TEXT, links_json TEXT);
    CREATE TABLE member (organizationId TEXT, userId TEXT, role TEXT);
    INSERT INTO member VALUES ('org1', 'A', 'owner'), ('org1', 'B', 'member'), ('org2', 'C', 'owner');
    INSERT INTO timeline_events (id, user_id, device_id, source, is_shared) VALUES
      ('aVisit', 'A', NULL, 'gps_tracker', NULL), ('aChrome', 'A', NULL, 'chrome', NULL), ('aMemo', 'A', NULL, 'telegram', NULL),
      ('bVisit', 'B', NULL, 'google', NULL), ('bMemo', 'B', NULL, 'whatsapp', NULL), ('bCardShared', 'B', NULL, 'card', 1),
      ('bChromeShared', 'B', NULL, 'chrome', 1), ('bTrackVisit', NULL, 'tb', 'gps_tracker', NULL),
      ('cVisit', 'C', NULL, 'gps_tracker', NULL), ('cDevVisit', NULL, 'phoneC', 'gps_tracker', NULL),
      ('legacyVisit', NULL, NULL, 'google', NULL), ('legacyChrome', NULL, NULL, 'chrome', NULL);
  `)
  const visible = (scope) => {
    const cond = eventScopeCondition('e', scope)
    return db.prepare(`SELECT id FROM timeline_events e WHERE ${cond.sql} ORDER BY id`).all(...cond.args).map(r => r.id)
  }
  const base = { isAdmin: false, isOrgManager: false, canManageLegacy: false }

  // 주인 없이 기기 이름만 있는 기록은 누구에게도 보이지 않음
  // 본인 기록은 전부, 구성원 기록은 방문 기록 + 공유된 메모·지출만 (웹기록은 공유해도 제외)
  assert.deepEqual(
    visible({ ...base, userId: 'A', orgId: 'org1' }),
    ['aChrome', 'aMemo', 'aVisit', 'bCardShared', 'bVisit', 'legacyVisit']
  )
  // 다른 조직 기록은 보이지 않음
  assert.deepEqual(visible({ ...base, userId: 'C', orgId: 'org2' }), ['cVisit', 'legacyVisit'])
  // 조직이 없으면 본인 기록만
  assert.deepEqual(visible({ ...base, userId: 'A', orgId: null }), ['aChrome', 'aMemo', 'aVisit'])
  // 시스템 관리자는 사용자·기기 미지정 레거시 기록 전부
  assert.deepEqual(
    visible({ ...base, userId: 'A', orgId: null, isAdmin: true }),
    ['aChrome', 'aMemo', 'aVisit', 'legacyChrome', 'legacyVisit']
  )

  // 앱의 동선이 있는 날은 웹이 만든 방문 대신 앱의 방문만. 메모와 다른 날 · 다른 사람의 방문은 그대로
  db.exec(`
    INSERT INTO trace_days VALUES ('A', '2026-12-30', 'phone', '{}');
    INSERT INTO timeline_events VALUES
      ('trace_1', 'A', NULL, 'gps_tracker', NULL, '2026-12-30'), ('aOtherDay', 'A', NULL, 'gps_tracker', NULL, '2026-12-29');
  `)
  assert.deepEqual(visible({ ...base, userId: 'A', orgId: null }), ['aChrome', 'aMemo', 'aOtherDay', 'trace_1'])
  assert.deepEqual(
    visible({ ...base, userId: 'A', orgId: 'org1' }),
    ['aChrome', 'aMemo', 'aOtherDay', 'bCardShared', 'bVisit', 'legacyVisit', 'trace_1']
  )
})

test('dataScope: only owners can modify events and photos', () => {
  const memberB = { userId: 'B', orgId: 'org1', isAdmin: false, isOrgManager: false, canManageLegacy: false }
  const ownerA = { userId: 'A', orgId: 'org1', isAdmin: false, isOrgManager: true, canManageLegacy: false }

  assert.equal(canModifyEvent({ user_id: 'B' }, memberB), true)
  assert.equal(canModifyEvent({ user_id: null, device_id: 'TB' }, memberB), false)
  assert.equal(canModifyEvent({ user_id: 'A' }, memberB), false)
  assert.equal(canModifyEvent({ user_id: null }, memberB), false)
  // 조직 owner 도 구성원 기록은 수정 불가
  assert.equal(canModifyEvent({ user_id: 'B' }, ownerA), false)
  // 레거시(NULL) 기록은 canManageLegacy 일 때만
  assert.equal(canModifyEvent({ user_id: null }, ownerA), false)
  assert.equal(canModifyEvent({ user_id: null }, { ...ownerA, canManageLegacy: true }), true)

  // 사진: 소유자 본인만, 레거시 사진은 이벤트 수정 권한을 따름
  assert.equal(canModifyPhoto({ user_id: 'B' }, memberB, false), true)
  assert.equal(canModifyPhoto({ user_id: 'A' }, memberB, true), false)
  assert.equal(canModifyPhoto({ user_id: null }, memberB, true), true)
  assert.equal(canModifyPhoto({ user_id: null }, memberB, false), false)
})

test('journalStore: journals are private per user', async () => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(COMMON_SCHEMA_SQL)
  sqlite.exec(`
    CREATE TABLE journal_applied_events (user_id TEXT NOT NULL, event_id TEXT NOT NULL, journal_date TEXT NOT NULL,
      created_at TEXT, PRIMARY KEY (user_id, event_id));
    INSERT INTO timeline_events (id, user_id, journal_date, timestamp, source, category, title, is_applied) VALUES
      ('ev1', 'admin', '2026-12-01', '2026-12-01T10:00:00+09:00', 'memo', 'memo', 'a', 1),
      ('ev2', 'member', '2026-12-01', '2026-12-01T11:00:00+09:00', 'memo', 'memo', 'b', 0);
  `)
  const db = {
    get: async (sql, args = []) => sqlite.prepare(sql).get(...args),
    all: async (sql, args = []) => sqlite.prepare(sql).all(...args),
    run: async (sql, args = []) => {
      const r = sqlite.prepare(sql).run(...args)
      return { changes: Number(r.changes) }
    }
  }

  // 같은 날짜에 각자 일기 작성 가능 (서로 덮어쓰지 않음)
  await saveJournal(db, 'admin', '2026-12-01', { title: '제목', content: '관리자 일기' })
  assert.equal(await getJournal(db, 'member', '2026-12-01'), undefined)
  assert.deepEqual(await listJournals(db, 'member'), [])
  await saveJournal(db, 'member', '2026-12-01', { content: '구성원 일기' })
  await updateJournalContent(db, 'admin', '2026-12-01', c => `${c}\n추가`)
  assert.equal((await getJournal(db, 'member', '2026-12-01'))?.content, '구성원 일기')
  const saved = await getJournal(db, 'admin', '2026-12-01')
  assert.equal(saved?.content, '관리자 일기\n추가')
  assert.equal(saved?.title, '제목')
  assert.equal(typeof saved?.updated_at, 'number')
  assert.deepEqual((await listJournals(db, 'admin')).map(j => j.date), ['2026-12-01'])

  // 반영 상태는 사용자별
  await markEventsApplied(db, 'member', [{ id: 'ev2', journal_date: '2026-12-01' }])
  const rows = () => sqlite.prepare('SELECT * FROM timeline_events ORDER BY id').all().map(r => ({ ...r }))
  const appliedFor = async userId => (await applyViewerAppliedState(db, userId, rows())).map(r => Number(r.is_applied))
  assert.deepEqual((await appliedFor('admin'))[1], 0)
  assert.deepEqual((await appliedFor('member'))[1], 1)
  await unmarkEventsApplied(db, 'admin', ['ev1', 'ev2'])
  assert.deepEqual((await appliedFor('admin')), [0, 0])
  assert.deepEqual((await appliedFor('member'))[1], 1)
})

test('common schema: web tables have the same columns and types as docs/common-schema.sql', () => {
  const columnsOf = (sql) => {
    const db = new DatabaseSync(':memory:')
    db.exec(sql)
    return Object.fromEntries(COMMON_TABLES.map(table => [
      table,
      db.prepare(`PRAGMA table_info(${table})`).all().map(c => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value} ${c.pk}`)
    ]))
  }
  const shared = readFileSync(join(fileURLToPath(new URL('..', import.meta.url)), 'docs/common-schema.sql'), 'utf8')
  const web = columnsOf(COMMON_SCHEMA_SQL)
  assert.deepEqual(web, columnsOf(shared))
  for (const table of COMMON_TABLES) assert.ok(web[table].length > 0, table)
  for (const [table, column] of Object.entries(COMMON_TABLE_MARKERS)) {
    assert.ok(web[table].some(c => c.startsWith(`${column} `)), table)
  }
})

test('common values: KST timestamps, app message sources and default diary visibility', () => {
  assert.equal(normalizeKstTimestamp('2026-12-30T14:30'), '2026-12-30T14:30:00+09:00')
  assert.equal(normalizeKstTimestamp('2026-12-30T14:30:00+09:00'), '2026-12-30T14:30:00+09:00')
  assert.equal(normalizeKstTimestamp('2026-12-30T05:30:00.000Z'), '2026-12-30T14:30:00+09:00')
  assert.equal(kstToMs('2026-12-30T14:30:00+09:00'), Date.parse('2026-12-30T05:30:00Z'))
  assert.equal(kstToMs('2026-12-30T14:30:00'), Date.parse('2026-12-30T05:30:00Z'))
  assert.equal(toKstIso(Date.parse('2026-12-30T05:30:00Z')), '2026-12-30T14:30:00+09:00')

  assert.equal(resolveAppMessageSource('sms'), 'sms')
  assert.equal(resolveAppMessageSource('문자 · 알림 전달 앱', 'sms'), 'sms')
  assert.equal(resolveAppMessageSource('Tele', 'telegram'), 'memo')

  // 문자와 알림은 지출일 때만 일기 타임라인에 기본으로 나옴
  const shown = item => isEventVisibleInJournal({ category: 'memo', node_event_id: null, metadata_json: null, is_applied: 0, title: 'x', ...item }, '')
  assert.equal(shown({ source: 'sms', amount: 0 }), false)
  assert.equal(shown({ source: 'notification', amount: 0 }), false)
  assert.equal(shown({ source: 'sms', amount: 5500 }), true)
  assert.equal(shown({ source: 'sms', amount: -5500 }), true)
  assert.equal(shown({ source: 'manual', amount: 0 }), true)
})

test('schemas: event inputs are coerced and validated', () => {
  const created = createEventSchema.parse({ journal_date: '2026-12-18', title: '  점심  ', amount: '12000', lat: '', lng: null })
  assert.equal(created.title, '점심')
  assert.equal(created.source, 'manual')
  assert.equal(created.amount, 12000)
  assert.equal(created.lat, null)
  assert.equal(created.lng, null)
  assert.equal(createEventSchema.safeParse({ journal_date: '2026/12/18', title: 'x' }).success, false)
  assert.equal(createEventSchema.safeParse({ journal_date: '2026-12-18', title: 'x', source: 'gps_tracker' }).success, false)
  assert.equal(createEventSchema.safeParse({ journal_date: '2026-12-18', title: 'x', lat: 91 }).success, false)

  // 부분 수정: 보내지 않은 필드는 undefined, amount 는 null 로 비우기 가능
  assert.deepEqual(updateEventSchema.parse({ amount: '' }), { amount: null })
  assert.equal(updateEventSchema.parse({}).amount, undefined)
  assert.equal(updateEventSchema.safeParse({ is_shared: 'yes' }).success, false)

  assert.deepEqual(eventIdsBodySchema.parse({ ids: ['a', 'a', '', 3, 'b'] }).ids, ['a', 'b'])
  assert.equal(eventIdsBodySchema.safeParse({ ids: ['', 1] }).success, false)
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

  // 공공데이터: 영문·한글 제목 두 줄, 이름·주소 열 이름이 제각각, 따옴표 안의 쉼표
  const temples = [
    '"VESTION_CD","VESTION_NM","LOTNO_ADDR","LOTNO_DADDR","ROAD_ADDR","RONA_DADDR","LOT","LAT"',
    '"사찰코드","사찰명","지번주소","지번상세주소","도로명주소","도로명상세주소","경도","위도"',
    '"911","마곡사","충청남도 공주시 사곡면 운암리 567","","","","127.0123055","36.5590782"',
    '"912","갑사, 본당","지번","","도로명","","127.18","36.36"',
    '"913","좌표 없음","주소","","","","",""'
  ]
  const expected = [
    { title: '마곡사', lat: 36.5590782, lng: 127.0123055, address: '충청남도 공주시 사곡면 운암리 567', source: 'csv' },
    { title: '갑사, 본당', lat: 36.36, lng: 127.18, address: '도로명', source: 'csv' }
  ]
  assert.deepEqual(parsePlacesFile(temples.join('\r\n')), expected)
  assert.deepEqual(parsePlacesFile(temples.filter((_, i) => i !== 1).join('\n')), expected)
  assert.deepEqual(parsePlacesFile('장소명,위도,경도,주소\n역,37.4,127.0,서울')[0].title, '역')
  assert.throws(() => parsePlacesFile('구분,시도,상세주소,사찰명\n1,서울,서울 강남구,봉은사'), /위도·경도/)

  assert.deepEqual(
    parseGoogleMapsUrl('https://www.google.com/maps/place/Seoul+Station/@37.5547,126.9707,17z'),
    { title: 'Seoul Station', address: '', lat: 37.5547, lng: 126.9707, source: 'google' }
  )
  assert.equal(parseGoogleMapsUrl('https://maps.google.com/?q=37.1,127.2')?.lat, 37.1)
  assert.equal(parseGoogleMapsUrl('https://maps.google.com/'), null)
})

test('gps: cleaning, spike removal, visit/activity and clustering', () => {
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
})

test('journal visibility: per-user diary rules for own and family records', () => {
  const base = { id: 'e1', title: '카페', timestamp: '2026-12-18T10:00:00', is_hidden: 0, is_applied: 0 }
  // 내 메모·지출: 항상 표시 / 가족이 공유한 메모: 내가 반영했을 때만
  assert.equal(isEventVisibleInJournal({ ...base, source: 'manual', can_modify: true }, ''), true)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'card', can_modify: false }, ''), false)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'card', can_modify: false, is_applied: 1 }, ''), true)
  // 방문: 반영했거나 본문에 ID가 있을 때
  assert.equal(isEventVisibleInJournal({ ...base, source: 'gps_tracker', can_modify: false }, ''), false)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'gps_tracker', can_modify: false, is_applied: 1 }, ''), true)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'gps_tracker' }, 'x <!-- id:e1 -->'), true)
  // 소유자가 숨겨도 내가 반영한 항목은 내 일기에 유지
  assert.equal(isEventVisibleInJournal({ ...base, source: 'gps_tracker', is_hidden: 1, is_applied: 1 }, ''), true)
  assert.equal(isEventVisibleInJournal({ ...base, source: 'manual', can_modify: true, is_hidden: 1 }, ''), false)
})

test('refiner: merged visits keep the merged node ids for linked records', () => {
  const row = (id, ts) => ({
    id, journal_date: '2026-12-18', timestamp: ts, source: 'gps_tracker', category: 'location',
    title: '우리집', lat: 37.5, lng: 127.0, user_id: 'me',
    metadata_json: JSON.stringify({ endTime: ts, durationMinutes: 1 })
  })
  const refined = refineTimelineEvents([row('a', '2026-12-18T02:11:00'), row('b', '2026-12-18T02:21:00')])
  const visits = refined.filter(e => !e.is_activity)
  assert.equal(visits.length, 1)
  assert.deepEqual(visits[0].merged_node_ids, ['b'])
})

test('refiner: the same visit from phone GPS and Google becomes one', () => {
  const visit = (id, source, title, from, to, lat, extra = {}) => ({
    id, source, title, journal_date: '2026-12-30', category: 'location', user_id: 'u1', lat, lng: 127, is_hidden: 0,
    timestamp: `2026-12-30T${from}:00+09:00`, metadata_json: JSON.stringify({ semanticType: 'visit', endTime: `2026-12-30T${to}:00+09:00` }), ...extra
  })
  const google = visit('g', 'google', 'AK플라자', '11:19', '14:32', 37.26616)
  const gps = visit('p', 'gps_tracker', 'AK플라자', '11:22', '14:25', 37.26651)

  const [one, ...rest] = refineTimelineEvents([google, gps])
  assert.equal(rest.length, 0)
  assert.equal(one.id, 'g')
  assert.deepEqual(one.merged_node_ids, ['p'])
  assert.equal(one.duration_minutes, 193)

  // 일기에 반영한 쪽, 이름을 붙인 쪽을 남김
  assert.equal(refineTimelineEvents([google, { ...gps, is_applied: 1 }])[0].id, 'p')
  assert.equal(refineTimelineEvents([google, { ...gps, custom_title: '점심' }])[0].id, 'p')

  // 시간이 겹치지 않거나, 멀거나, 다른 사람이거나, 이름을 서로 다르게 붙였으면 그대로
  const count = (...rows) => refineTimelineEvents(rows).length
  assert.equal(count(google, visit('p', 'gps_tracker', 'AK플라자', '14:30', '16:00', 37.27)), 2)
  assert.equal(count(google, { ...gps, lat: 37.268 }), 2)
  assert.equal(count(google, { ...gps, title: '옆 가게', lat: 37.2668 }), 2)
  assert.equal(count(google, { ...gps, user_id: 'u2' }), 2)
  assert.equal(count({ ...google, custom_title: '점심' }, { ...gps, custom_title: '회의' }), 2)
})

test('journal: applying a place adds its linked records under the heading once', () => {
  const place = { id: 'p', category: 'location', title: '신라갈비', timestamp: '2026-12-30T15:33:00+09:00' }
  const msg = (id, time, title, description, amount) => ({ id, category: 'message', source: 'sms', title, description, amount, timestamp: `2026-12-30T${time}:00+09:00` })
  const items = [msg('a', '15:40', '010', '첫 줄\n둘째 줄'), msg('b', '15:40', '010', '다른 문자'), msg('c', '16:11', '카드', '', 78000)]
  const content = '## 1. 신라갈비 [15:33]\n![a.jpg](/api/photos/x)\n\n직접 쓴 글\n\n## 2. 집 [18:00]'

  const next = insertLinkedEventLines(content, place, items)
  assert.equal(next, '## 1. 신라갈비 [15:33]\n![a.jpg](/api/photos/x)\n- [15:40] **010** (첫 줄 둘째 줄)\n- [15:40] **010** (다른 문자)\n- [16:11] **카드** (78,000원)\n\n직접 쓴 글\n\n## 2. 집 [18:00]')
  assert.equal(insertLinkedEventLines(next, place, items), next)
  assert.equal(insertLinkedEventLines('직접 쓴 글', place, items), '직접 쓴 글')
  assert.equal(removeEventsFromJournalContent(next, [place, ...items]), '직접 쓴 글\n\n## 2. 집 [18:00]')
})

test('journal: a place is still found after its heading was renamed in the diary', () => {
  const at = (id, time, title) => ({ id, category: 'location', title, timestamp: `2026-12-30T${time}:00+09:00` })
  const cafe = at('c', '09:10', '예시커피')
  const home = at('h', '18:00', '집')
  const content = '## 1. 친구와 커피 [09:10]\n![a](/api/photos/x)\n\n직접 쓴 글\n\n## 2. 집 [18:00]'
  const resolved = withEditedHeadings(content, [cafe], [cafe, home])
  assert.equal(resolved[0].edited_title, '친구와 커피')
  assert.equal(removeEventsFromJournalContent(content, resolved), '직접 쓴 글\n\n## 2. 집 [18:00]')
  // 반영하지 않은 장소, 같은 시각이 둘, 다른 장소의 제목이면 짝짓지 않음
  assert.equal(withEditedHeadings(content, [cafe], [home])[0].edited_title, undefined)
  assert.equal(withEditedHeadings(content, [cafe], [cafe, at('d', '09:10', '옆 가게')])[0].edited_title, undefined)
  assert.equal(withEditedHeadings('## 1. 옆 가게 [09:10]', [cafe], [cafe, at('d', '09:10', '옆 가게')])[0].edited_title, undefined)
  // 앱이 시각을 바꾸면 고쳐 쓴 이름은 두고 시각만 맞춤
  assert.ok(renameEventLine(content, cafe, at('c', '09:20', '새 원본')).startsWith('## 1. 친구와 커피 [09:20]\n'))
})

test('journal: linking and unlinking messages and photos keeps the diary in step', () => {
  const cafe = { id: 'c', category: 'location', title: '카페', timestamp: '2026-12-30T09:10:00+09:00' }
  const home = { id: 'h', category: 'location', title: '집', timestamp: '2026-12-30T18:00:00+09:00' }
  const memo = { id: 'm', category: 'message', source: 'sms', title: '010', description: '안녕_하세요', timestamp: '2026-12-30T09:20:00+09:00' }
  const base = '## 1. 카페 [09:10]\n\n직접 쓴 글\n\n## 2. 집 [18:00]'
  const line = '- [09:20] **010** (안녕_하세요)'

  const linked = moveLinkedEventLine(base, memo, cafe)
  assert.equal(linked, `## 1. 카페 [09:10]\n${line}\n\n직접 쓴 글\n\n## 2. 집 [18:00]`)
  assert.equal(moveLinkedEventLine(linked, memo, home), `${base}\n${line}`)
  assert.equal(moveLinkedEventLine(linked.replace('안녕_', '안녕\\_'), memo, null), base)
  // 말을 덧붙인 줄은 그대로, 없는 줄을 빼면 그대로
  const extended = linked.replace(line, `${line} 반가웠다`)
  assert.equal(moveLinkedEventLine(extended, memo, null), extended)
  assert.equal(moveLinkedEventLine(base, memo, null), base)

  const photo = { id: 'p1', alt: '창가' }
  const withPhoto = movePlacePhotoLine(linked, photo, [cafe, home], cafe)
  assert.ok(withPhoto.startsWith(`## 1. 카페 [09:10]\n![창가](/api/photos/p1)\n${line}\n`))
  assert.equal(movePlacePhotoLine(withPhoto, photo, [cafe, home], cafe), withPhoto)
  assert.equal(movePlacePhotoLine(withPhoto, photo, [cafe, home], null), linked)
  assert.ok(movePlacePhotoLine(withPhoto, photo, [cafe, home], home).endsWith('## 2. 집 [18:00]\n![창가](/api/photos/p1)'))
  // 글 사이에 직접 넣은 사진은 빼지도, 또 넣지도 않음
  const byHand = base.replace('직접 쓴 글', '직접 쓴 글\n\n![창가](/api/photos/p1)')
  assert.equal(movePlacePhotoLine(byHand, photo, [cafe, home], null), byHand)
  assert.equal(movePlacePhotoLine(byHand, photo, [cafe, home], cafe), byHand)
})

test('journal: linked messages and card records nest under their place line', () => {
  const home = { id: 'home', timestamp: '2026-12-18T02:11:00', source: 'gps_tracker', category: 'location', title: '우리집', nodeNumber: 1, photos: [{ id: 'ph-1', alt: '아침' }] }
  const cafe = { id: 'cafe', timestamp: '2026-12-18T15:00:00', source: 'gps_tracker', category: 'location', title: '카페', nodeNumber: 2 }
  const memo = { id: 'memo', timestamp: '2026-12-18T18:08:00', source: 'telegram', category: 'memo', title: '빨래' }
  const card = { id: 'card', timestamp: '2026-12-18T09:30:00', source: 'card', category: 'expense', title: '편의점', amount: 3000 }
  const links = new Map([['memo', 'home'], ['card', 'home']])
  const eventMap = new Map([home, cafe, memo, card].map(e => [e.id, e]))

  let content = '오늘 일기'
  for (const ev of [home, memo, cafe, card]) {
    content = appendEventLinesToJournalContent(content, formatJournalEventLine(ev))
  }
  content = nestLinkedEventLines(content, links, eventMap)
  assert.ok(!content.includes('<!-- id:'))
  const lines = content.split('\n')
  const homeIdx = lines.findIndex(l => l === '## 1. 우리집 [02:11]')
  assert.ok(homeIdx >= 0)
  // H2 바로 아래 사진 MD, 그 아래에 연결된 결제/메시지가 시간순 리스트로 배치
  assert.equal(lines[homeIdx + 1], '![아침](/api/photos/ph-1)')
  assert.equal(lines[homeIdx + 2], '- [09:30] **편의점** (3,000원)')
  assert.equal(lines[homeIdx + 3], '- [18:08] **빨래**')
  assert.ok(content.startsWith('오늘 일기'))
  // 다시 실행해도 그대로
  assert.equal(nestLinkedEventLines(content, links, eventMap), content)

  // 장소가 본문에 없으면 그대로 둠
  const onlyMemo = appendEventLinesToJournalContent('', formatJournalEventLine(memo))
  assert.equal(nestLinkedEventLines(onlyMemo, links, eventMap), onlyMemo)

  // 장소를 반영 취소하면 H2 와 사진은 지워지고 연결 기록 리스트는 남음
  const removed = removeEventsFromJournalContent(content, [home])
  assert.ok(!removed.includes('## 1. 우리집'))
  assert.ok(!removed.includes('/api/photos/ph-1'))
  assert.match(removed, /^- \[09:30\] \*\*편의점\*\*/m)
  assert.match(removed, /^- \[18:08\] \*\*빨래\*\*/m)
  // 연결 기록만 반영 취소
  const memoRemoved = removeEventsFromJournalContent(content, [memo])
  assert.ok(!memoRemoved.includes('빨래'))
  assert.match(memoRemoved, /^- \[09:30\] \*\*편의점\*\*/m)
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
  assert.equal(first.timestamp, '2026-12-17T23:00:00+09:00')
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
  assert.equal(line, '- [09:30] [Nuxt 질문](https://claude.ai/chat/c-1)\n')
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
  const all = ['places', 'trace', 'track', 'gps', 'timeline', 'memos']
  assert.deepEqual(resolveSyncWebhookSources(undefined, null), all)
  assert.deepEqual(resolveSyncWebhookSources('all', null), all)
  assert.deepEqual(resolveSyncWebhookSources('photos, GPS', null), ['trace', 'gps'])
  assert.equal(resolveSyncWebhookSources('photos,nope', null), null)
  assert.deepEqual(resolveSyncWebhookSources(undefined, { object: { key: 'photos/u/1/a.JPG' } }), [])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { object: { key: 'gtrace/trace/2026/12/2026-12-30-ab12cd34.jsonl' } }), ['trace'])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { Records: [{ s3: { object: { key: 'timeline/1/latest.json' } } }] }), ['timeline'])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { key: 'messages/2026/12/22/131536-abc.json' }), ['memos'])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { key: 'messages/2026/12/2026-12-22.jsonl' }), ['memos'])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { key: 'messages/files/20261222-131536-123-a.jpg' }), ['memos'])
  assert.deepEqual(resolveSyncWebhookSources('memos', null), ['memos'])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { source: 'someapp', hello: 1 }), all)
  assert.deepEqual(resolveSyncWebhookSources('gps', { key: 'a.jpg' }), ['gps'])
  assert.deepEqual(parsePendingSources('trace,gps,trace,x,'), ['trace', 'gps'])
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

test('personal storage: folders, endpoint and sealed secrets', () => {
  assert.equal(normalizeStorageFolder(' /timeline//2026 '), 'timeline/2026/')
  assert.equal(normalizeStorageFolder(''), '')
  assert.equal(normalizeStorageFolder('a/../b'), null)
  assert.equal(joinStorageFolder(normalizeStorageFolder('/waylog'), 'timeline/'), 'waylog/timeline/')
  assert.equal(joinStorageFolder('', 'photos/'), 'photos/')
  assert.equal(joinStorageFolder('waylog/', ''), 'waylog/')
  assert.equal(normalizeStorageEndpoint('https://abc.r2.cloudflarestorage.com/'), 'https://abc.r2.cloudflarestorage.com')
  assert.equal(normalizeStorageEndpoint('http://abc.example.com'), null)

  const sealed = sealSecret('my-secret-key', 'server-secret')
  assert.notEqual(sealed, 'my-secret-key')
  assert.equal(openSecret(sealed, 'server-secret'), 'my-secret-key')
  assert.equal(openSecret(sealed, 'other-secret'), null)
  assert.equal(openSecret('garbage', 'server-secret'), null)
})

test('personal storage: memo folder format', () => {
  const folder = 'messages/'
  assert.equal(classifyMemoObjectKey('messages/2026/12/22/131536-abc.json', folder), 'item')
  assert.equal(classifyMemoObjectKey('messages/2026-12-22/abc.json', folder), 'item')
  assert.equal(classifyMemoObjectKey('messages/sub/abc.json', folder), 'item')
  assert.equal(classifyMemoObjectKey('messages/2026/12/2026-12-22.jsonl', folder), 'daily')
  assert.equal(classifyMemoObjectKey('messages/files/20261222-131536-123-a.jpg', folder), null)
  assert.equal(classifyMemoObjectKey('messages/2026/12/files/20261222-a.json', folder), null)
  assert.equal(classifyMemoObjectKey('other/2026/12/2026-12-22.jsonl', folder), null)

  const line = {
    id: 'abc-1', channel: 'sms', app: null, sender: '1588', title: null, text: '교보문고 4,000원 승인',
    sentAt: null, receivedAt: '2026-12-22T04:15:36.000Z', source: 'phone',
    location: { latitude: 37.5, longitude: 127 },
    attachments: [{ type: 'photo', key: 'messages/files/20261222-131536-123-a.jpg', size: 10 }, { type: 'file', key: '../x', size: 1 }]
  }
  const memos = parseMemoJsonl(`${JSON.stringify(line)}\n{broken\n${JSON.stringify({ id: 'x' })}\n`)
  assert.equal(memos.length, 1)
  assert.equal(memos[0].attachments.length, 1)
  assert.deepEqual(memos[0].location, { latitude: 37.5, longitude: 127 })
  assert.equal(toStoredMemo({ ...line, text: '', attachments: [] }), null)
  assert.equal(normalizeKstTimestamp('2026-12-22T04:15:36.000Z'), '2026-12-22T13:15:36+09:00')
})

test('storage notifications: file paths, tracks, drafts', () => {
  const body = JSON.stringify({ event: 'sync.completed', objects: [{ key: 'waylog/messages/2026/12/22/131536-a.json' }, { key: 'waylog/photos/2026/12/IMG_1.jpg' }] })
  assert.deepEqual(resolveSyncWebhookSources(undefined, JSON.parse(body)), ['memos'])
  assert.equal(isTestNotification(undefined, undefined, { event: 'webhook.test' }), true)
  assert.equal(isTestNotification(undefined, undefined, { event: 'sync.completed' }), false)

  assert.equal(joinStorageFolder('ui/', 'ui/files/timeline/'), 'ui/files/timeline/')

  // GTrace 위치 트랙 JSONL(LocationLog.kt) 파싱 검증
  const parsedTrack = parseTrackJsonl([
    JSON.stringify({ id: 'a1b2c3d4-1766761800000', time: '2026-12-26T15:10:00Z', lat: 37.566512, lng: 126.978012, acc: 15, alt: 42, speed: 4, battery: 85 }),
    '{broken json',
    JSON.stringify({ id: 'a1b2c3d4-1766761860000', time: '2026-12-26T15:11:00Z', lat: 0, lng: 0 })
  ].join('\n'))
  assert.equal(parsedTrack.length, 1)
  assert.equal(parsedTrack[0].externalId, 'a1b2c3d4-1766761800000')
  assert.equal(parsedTrack[0].deviceId, 'a1b2c3d4')
  assert.equal(parsedTrack[0].altitude, 42)
  assert.equal(parsedTrack[0].accuracy, 15)

  // GTrace 메시지 JSONL(time · amount · folder · category) 상위 호환 파싱 & AI 초안(drafts/*.md) 파싱 검증
  const gtraceMemo = toStoredMemo({
    id: 'gt-1',
    time: '2026-12-28T10:15:00+09:00',
    source: 'sms',
    folder: 'pay',
    category: 'cafe',
    title: '스타벅스',
    text: '',
    amount: 5500
  })
  assert.ok(gtraceMemo)
  assert.equal(gtraceMemo.receivedAt, '2026-12-28T10:15:00+09:00')
  assert.equal(gtraceMemo.amount, 5500)
  assert.equal(gtraceMemo.folder, 'pay')
  assert.equal(gtraceMemo.title, '스타벅스')

  const draft = parseDraftMarkdown('---\ntitle: "겨울 산책"\nweather: cloudy\ntags: [산책, 커피]\n---\n\n## 1. 공원 [10:00]\n산책했다.')
  assert.equal(draft.title, '겨울 산책')
  // 예전 파일에 적힌 날씨는 무시
  assert.equal('weather' in draft, false)
  assert.equal(draft.tags, '산책, 커피')
  assert.equal(draft.content, '## 1. 공원 [10:00]\n산책했다.')

  // GTrace 초안: 본문 첫 줄의 `# 제목` 은 제목과 겹치므로 뗌
  const gtraceDraft = parseDraftMarkdown('---\ndate: 2026-12-28\ntitle: 겨울 산책\nstatus: draft\n---\n\n# 겨울 산책\n\n본문')
  assert.equal(gtraceDraft.title, '겨울 산책')
  assert.equal(gtraceDraft.content, '본문')
  assert.equal(parseDraftMarkdown('---\ntitle: 하루\n---\n# 다른 제목\n글').content, '# 다른 제목\n글')

  // 완성된 일기 md: 경로와 되읽기
  assert.equal(datedMarkdownKey('gtrace/journals/', '2026-12-28'), 'gtrace/journals/2026/12/2026-12-28.md')
  const diary = { date: '2026-12-28', title: '그는 "안녕" 했다', content: '## 1. 공원 [10:00]\n글', tags: '산책, 커피' }
  assert.deepEqual({ date: diary.date, ...parseDraftMarkdown(buildJournalMarkdown(diary)) }, diary)

  // 저장소 md 의 사진은 md 파일 기준 상대 주소로
  const mdKey = 'gtrace/journals/2026/12/2026-12-30.md'
  assert.equal(relativeStorageLink(mdKey, 'gtrace/photos/2026/12/a.jpg'), '../../../photos/2026/12/a.jpg')
  assert.equal(relativeStorageLink(mdKey, 'cam/서점 (1).jpg'), '../../../../cam/서점%20%281%29.jpg')
  assert.equal(relativeStorageLink('2026-12-30.md', 'a.jpg'), 'a.jpg')
  const withPhotos = '![a](/api/photos/ph-1)\n글 ![b](/api/photos/ph-2 "제목") ![c](/api/photos/ph-3)\n![a](/api/photos/ph-1)\n/api/photos/ph-1'
  assert.deepEqual(findAppPhotoIds(withPhotos), ['ph-1', 'ph-2', 'ph-3'])
  assert.equal(
    toRelativePhotoLinks(withPhotos, mdKey, new Map([['ph-1', 'gtrace/photos/1.jpg'], ['ph-2', 'gtrace/photos/2.jpg']])),
    '![a](../../../photos/1.jpg)\n글 ![b](../../../photos/2.jpg "제목") ![c](/api/photos/ph-3)\n![a](../../../photos/1.jpg)\n/api/photos/ph-1'
  )

  // 다중 폴더 수집 + 같은 분류 중첩 합치기 + 다른 분류 중첩 시 최장 경로 우선(Longest Prefix Match)
  assert.deepEqual(collapseNestedFolders(['a/b/', 'a/', 'c/']), ['a/', 'c/'])
  const nestedFolders = {
    timeline: ['waylog/logs/timeline/', 'waylog/timeline-backup/'],
    photos: ['waylog/cam/'],
    memos: ['waylog/logs/']
  }
  assert.equal(matchStorageFolderKind('waylog/logs/timeline/2026.json', nestedFolders), 'timeline')
  assert.equal(isOwnedByFolderKind('waylog/logs/timeline/2026.json', 'memos', nestedFolders), false)
  assert.equal(isOwnedByFolderKind('waylog/logs/memo/2026.json', 'memos', nestedFolders), true)
  assert.equal(matchStorageFolderKind('waylog/timeline-backup/old.json', nestedFolders), 'timeline')
  assert.deepEqual(
    resolveSyncWebhookSources(undefined, { objects: [{ key: 'waylog/logs/timeline/2026.json' }] }, nestedFolders),
    ['timeline']
  )

  // 사용자 폴더 prefix 기반 웹훅 소스 식별 및 일반폴더 무시
  const userFolders = { timeline: 'waylog/gps-timeline/', photos: 'waylog/cam/', memos: 'waylog/inbox/' }
  assert.deepEqual(resolveSyncWebhookSources(undefined, { objects: [{ key: 'waylog/cam/2026/12/a.jpg' }] }, userFolders), [])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { objects: [{ key: 'waylog/inbox/files/doc.pdf' }] }, userFolders), ['memos'])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { objects: [{ key: 'waylog/docs/manual.pdf' }] }, userFolders), [])

  // 타임라인 폴더를 지정하지 않으면 다른 폴더의 json 을 타임라인으로 보지 않음
  const noTimeline = { track: ['gtrace/gps/'], timeline: joinStorageFolderList('gtrace/', '', { allowEmpty: true }), photos: ['gtrace/photos/'], memos: ['gtrace/message/'] }
  assert.deepEqual(noTimeline.timeline, [])
  assert.equal(matchStorageFolderKind('gtrace/places/app-14f53158.json', noTimeline), null)
  assert.deepEqual(resolveSyncWebhookSources(undefined, { key: 'gtrace/places/glog.json' }, noTimeline), [])
  assert.deepEqual(resolveSyncWebhookSources(undefined, { key: 'gtrace/journals/2026/12/2026-12-28.md' }, noTimeline), [])

  // 메모 첨부 파일 key 정규화 (서브폴더 files/ 포함)
  assert.equal(resolveMemoAttachmentKey('files/20261222-a.pdf', 'waylog/', 'waylog/messages/'), 'waylog/messages/files/20261222-a.pdf')
  assert.equal(resolveMemoAttachmentKey('messages/files/20261222-a.pdf', 'waylog/', 'waylog/messages/'), 'waylog/messages/files/20261222-a.pdf')
  assert.equal(resolveMemoAttachmentKey('waylog/messages/files/20261222-a.pdf', 'waylog/', 'waylog/messages/'), 'waylog/messages/files/20261222-a.pdf')

  // 메모/지출 자동 판별
  const baseMemo = {
    id: 'm1', channel: 'sms', app: null, sender: '1588', title: null, text: '',
    sentAt: null, receivedAt: '2026-12-22T04:15:36.000Z', source: 'phone', location: null, attachments: []
  }
  const exp1 = parseExpenseFromStoredMemo({ ...baseMemo, text: '[신한카드] 스타벅스 5,500원 일시불 승인' })
  assert.ok(exp1)
  assert.equal(exp1.amount, 5500)
  assert.equal(exp1.category, 'cafe')
  assert.equal(exp1.payMethod, '신한카드')

  const exp2 = parseExpenseFromStoredMemo({ ...baseMemo, text: '교보문고 4,000원 승인 취소' })
  assert.ok(exp2)
  assert.equal(exp2.amount, 4000)
  assert.equal(exp2.isCancel, true)
  assert.match(exp2.title, /^\[취소\]/)

  // 서브폴더 경로별 동적 분류 (pay / memo / others / 커스텀 폴더 / files·연도 제외)
  assert.equal(extractMemoSubfolder('messages/pay/2026/12/24/a.json', 'messages/'), 'pay')
  assert.equal(extractMemoSubfolder('messages/memo/2026/12/24/b.json', 'messages/'), 'memo')
  assert.equal(extractMemoSubfolder('messages/others/2026/12/24/c.json', 'messages/'), 'others')
  assert.equal(extractMemoSubfolder('messages/work/2026/12/24/w.json', 'messages/'), 'work')
  assert.equal(extractMemoSubfolder('messages/files/20261224-a.jpg', 'messages/'), null)
  assert.equal(extractMemoSubfolder('messages/2026/12/24/d.json', 'messages/'), null)

  // pay/ 서브폴더(forcePay)에서는 결제 키워드 없이도 금액이 있으면 지출로 파싱
  const expForce = parseExpenseFromStoredMemo({ ...baseMemo, channel: 'memo', text: '점심 김치찌개 9,500원' }, { forcePay: true })
  assert.ok(expForce)
  assert.equal(expForce.amount, 9500)
  // 결제 신호 없는 일반 메모는 지출로 오분류하지 않음
  assert.equal(parseExpenseFromStoredMemo({ ...baseMemo, channel: 'memo', text: '내일 3,000원 챙겨가기' }), null)
  assert.equal(parseExpenseFromStoredMemo({ ...baseMemo, text: '[Web발신] 인증번호 123456' }), null)
})

test('exportData: date conditions become UTC ranges in the given time zone', () => {
  const now = Date.parse('2026-12-25T03:00:00Z') // 서울 12월 25일 12시
  assert.equal(new Date(zonedStartOfDay('2026-12-25', 'Asia/Seoul')).toISOString(), '2026-12-24T15:00:00.000Z')
  // 날짜만: from 0시 ~ to 다음 날 0시 (미포함)
  assert.deepEqual(resolveExportRange({ from: '2026-12-24', to: '2026-12-25', tz: 'Asia/Seoul' }, now), {
    start: '2026-12-23T15:00:00.000Z', end: '2026-12-25T15:00:00.000Z', label: '2026-12-24_2026-12-25'
  })
  // 조건 없음: 오늘 하루
  assert.deepEqual(resolveExportRange({ tz: 'Asia/Seoul' }, now), { start: '2026-12-24T15:00:00.000Z', end: null, label: '2026-12-25' })
  // 최근 3일 (오늘 포함)
  assert.equal(resolveExportRange({ days: 3, tz: 'Asia/Seoul' }, now).start, '2026-12-22T15:00:00.000Z')
  // 이어받기만: 기간 없음
  assert.deepEqual(resolveExportRange({ after: 120, tz: 'Asia/Seoul' }, now), { start: null, end: null, label: 'after-120' })
  // 서머타임이 있는 시간대
  assert.equal(new Date(zonedStartOfDay('2026-07-01', 'America/New_York')).toISOString(), '2026-07-01T04:00:00.000Z')
  assert.throws(() => resolveExportRange({ from: '2026-12-25', to: '2026-12-24', tz: 'Asia/Seoul' }, now), /RANGE_INVALID/)
})

test('exportData: points are written in each format', () => {
  const points = [
    { id: 7, time: '2026-12-25T01:00:00.000Z', lat: 37.5, lng: 127.0, accuracy: 12, altitude: null, speed: 0, battery: 80, device: 'my, phone' }
  ]
  const range = { start: '2026-12-24T15:00:00.000Z', end: null, label: '2026-12-25' }
  const json = JSON.parse(formatExportPoints('json', points, { next: 7, hasMore: false, range }).body)
  assert.equal(json.count, 1)
  assert.equal(json.next, 7)
  assert.equal(formatExportPoints('jsonl', points, { next: 7, hasMore: false, range }).body.trim().split('\n').length, 1)
  const csv = formatExportPoints('csv', points, { next: 7, hasMore: false, range }).body.split('\n')
  assert.equal(csv[0], 'id,time,lat,lng,accuracy,altitude,speed,battery,device')
  assert.equal(csv[1], '7,2026-12-25T01:00:00.000Z,37.5,127,12,,0,80,"my, phone"')
  const geo = JSON.parse(formatExportPoints('geojson', points, { next: 7, hasMore: false, range }).body)
  assert.deepEqual(geo.features[0].geometry.coordinates, [127, 37.5])
})

test('i18n: messages have no HTML-like tags (vue-i18n fails the build on them)', () => {
  for (const locale of ['ko', 'en']) {
    const messages = JSON.parse(readFileSync(new URL(`../i18n/locales/${locale}.json`, import.meta.url), 'utf8'))
    const bad = []
    const walk = (node, path) => {
      for (const [key, value] of Object.entries(node)) {
        const next = path ? `${path}.${key}` : key
        if (value && typeof value === 'object') walk(value, next)
        else if (/<[^>]*>/.test(String(value))) bad.push(next)
      }
    }
    walk(messages, '')
    assert.deepEqual(bad, [], `${locale}: ${bad.join(', ')}`)
  }
})

test('mcp: initialize, tools, errors and notifications follow JSON-RPC', async () => {
  const server = {
    name: 'glog',
    version: '1.0.0',
    instructions: 'hi',
    tools: [{ name: 'echo', description: 'echo', inputSchema: { type: 'object' } }],
    async callTool(name, args) {
      if (args.fail) throw new McpToolError('bad input')
      return toolText({ name, args })
    }
  }
  const init = await handleMcpBody({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, server)
  assert.equal(init.result.protocolVersion, '2025-03-26')
  assert.equal(init.result.serverInfo.name, 'glog')
  assert.ok(init.result.capabilities.tools)
  const unknownVersion = await handleMcpBody({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, server)
  assert.equal(unknownVersion.result.protocolVersion, '2025-06-18')

  assert.equal(await handleMcpBody({ jsonrpc: '2.0', method: 'notifications/initialized' }, server), null)
  const list = await handleMcpBody({ jsonrpc: '2.0', id: 'a', method: 'tools/list' }, server)
  assert.deepEqual(list.result.tools.map(t => t.name), ['echo'])

  const ok = await handleMcpBody({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { x: 1 } } }, server)
  assert.deepEqual(JSON.parse(ok.result.content[0].text), { name: 'echo', args: { x: 1 } })
  const failed = await handleMcpBody({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'echo', arguments: { fail: true } } }, server)
  assert.equal(failed.result.isError, true)
  assert.equal(failed.result.content[0].text, 'bad input')

  assert.equal((await handleMcpBody({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope' } }, server)).error.code, -32602)
  assert.equal((await handleMcpBody({ jsonrpc: '2.0', id: 6, method: 'what' }, server)).error.code, -32601)
  assert.equal((await handleMcpBody({ id: 7 }, server)).error.code, -32600)
  assert.equal((await handleMcpBody(null, server)).error.code, -32700)

  const batch = await handleMcpBody([
    { jsonrpc: '2.0', id: 8, method: 'ping' },
    { jsonrpc: '2.0', method: 'notifications/initialized' }
  ], server)
  assert.deepEqual(batch, [{ jsonrpc: '2.0', id: 8, result: {} }])
})

test('mapOverlays: near-route attractions, WMS tile box and saved choice', () => {
  const seoul = [[37.5665, 126.978], [37.4979, 127.0276]]
  const at = (name, lat, lng) => [name, '', lat, lng, 1, 'landmark']
  const list = [at('경로 중간', 37.532, 127.003), at('5km 밖', 37.6584, 126.9779), at('부산', 35.16, 129.16)]
  assert.deepEqual(placesNearRoutes(list, [], [seoul]).map(a => a.name), ['경로 중간'])
  assert.deepEqual(placesNearRoutes(list, [], []), [])
  // 30km 넘는 구간은 직선 중간을 "주위"로 보지 않음
  const far = [[37.5665, 126.978], [35.1796, 129.0756]]
  assert.deepEqual(placesNearRoutes([at('중간', 36.373, 128.027), at('끝', 35.16, 129.1)], [], [far]).map(a => a.name), ['끝'])

  // 그룹: 관광지와 같은 곳은 그룹 쪽만 남고 유명한 정도를 물려받음
  const temples = { name: '전통사찰', places: [['가까운 절', 37.56, 126.98], ['조계사', 37.574, 126.9818], ['먼 절', 35.16, 129.16]] }
  const merged = placesNearRoutes([['조계사', 'Jogyesa', 37.5739, 126.9817, 12, 'temple']], [temples], [seoul])
  assert.deepEqual(merged.map(p => [p.name, p.overlay, p.rank]), [['조계사', 'group:전통사찰', 12], ['가까운 절', 'group:전통사찰', 0]])
  assert.deepEqual(parseHiddenGroups('["전통사찰",1]'), ['전통사찰'])
  assert.deepEqual(parseHiddenGroups('{bad'), [])

  const url = new URL(vworldWmsTileUrl('KEY', 'lt_l_frstclimb', { x: 0, y: 0, z: 1 }))
  const [west, south, east, north] = url.searchParams.get('BBOX').split(',').map(Number)
  assert.ok(west < -20037508 && north > 20037508 && Math.abs(south) < 1 && Math.abs(east) < 1)
  assert.equal(usesWmsTile('trails', { x: 1746, y: 793, z: 11 }), false)
  assert.equal(usesWmsTile('trails', { x: 3492, y: 1586, z: 12 }), true)
  assert.equal(usesWmsTile('trails', { x: 3637, y: 1612, z: 12 }), false) // 도쿄

  assert.deepEqual(parseMapOverlays(null), ['trails', 'parks', 'attractions'])
  assert.deepEqual(parseMapOverlays(''), [])
  assert.deepEqual(parseMapOverlays('attractions,nope'), ['attractions'])

  const attractions = JSON.parse(readFileSync(new URL('../app/assets/data/attractions.json', import.meta.url), 'utf8'))
  for (const [name, , lat, lng, , kind] of attractions) {
    assert.ok(name && lat > 32.9 && lat < 38.7 && lng > 124.5 && lng < 132 && ATTRACTION_ICONS[kind], name)
  }
})

test('mapLayers: tile address order, coverage region and zoom limits', () => {
  const tile = { x: 1746, y: 793, z: 11 }
  // VWorld 안내서의 예시 주소 (y 먼저)
  assert.equal(vworldTileUrl('KEY', 'Base', tile), 'https://api.vworld.kr/req/wmts/1.0.0/KEY/Base/11/793/1746.png')
  assert.match(vworldTileUrl('KEY', 'Satellite', tile), /\.jpeg$/)
  assert.match(osmTileUrl(tile), /^https:\/\/[abc]\.tile\.openstreetmap\.org\/11\/1746\/793\.png$/)

  const inside = { seoul: [37.57, 126.98], busan: [35.1, 129.04], jeju: [33.5, 126.53], marado: [33.118, 126.267], ulleung: [37.48, 130.9], dokdo: [37.24, 131.87], baengnyeong: [37.97, 124.66], homigot: [36.08, 129.57], gageodo: [34.07, 125.12], goseong: [38.6, 128.35], pyongyang: [39.03, 125.75] }
  for (const [name, [lat, lng]] of Object.entries(inside)) assert.equal(isInVworldRegion(lat, lng), true, name)
  const outside = { tsushima: [34.2, 129.29], tsushimaNorth: [34.68, 129.45], fukuoka: [33.59, 130.4], tokyo: [35.68, 139.77], shenyang: [41.8, 123.43], paris: [48.86, 2.35] }
  for (const [name, [lat, lng]] of Object.entries(outside)) assert.equal(isInVworldRegion(lat, lng), false, name)

  assert.equal(usesVworldTile({ x: 27, y: 12, z: 5 }), false)
  assert.equal(usesVworldTile({ x: 54, y: 24, z: 6 }), true)
  assert.equal(usesVworldTile(tile), true)
  assert.equal(usesVworldTile({ x: 3637, y: 1612, z: 12 }), false) // 도쿄

  assert.equal(parseMapBase('vworldSatellite'), 'vworldSatellite')
  assert.equal(parseMapBase('nope'), 'osm')
})

test('diary editor: markdown stays readable and keeps reflected lines matchable', () => {
  // 편집기가 내보내는 이스케이프 → 저장 형식
  assert.equal(
    fromEditorMarkdown('## 1. 카페 \\[09:15\\]\n\n- \\[09:20\\] **커피** &lt;!-- id:a\\_1 --&gt;\n\n\n\n가격 &lt; 100 &amp; \\~3시'),
    '## 1. 카페 [09:15]\n\n- [09:20] **커피** <!-- id:a_1 -->\n\n가격 < 100 & ~3시'
  )
  // 풀면 뜻이 바뀌는 것 · 코드 안은 그대로
  assert.equal(fromEditorMarkdown('\\[글\\](주소)'), '\\[글\\](주소)')
  assert.equal(fromEditorMarkdown('\\[x\\] 할일'), '\\[x\\] 할일')
  assert.equal(fromEditorMarkdown('&amp;lt;'), '&amp;lt;')
  assert.equal(fromEditorMarkdown('```\n&lt; \\[a\\]\n```'), '```\n&lt; \\[a\\]\n```')
  // 편집기가 버리는 HTML · 주석은 글자로 넣고, 비교 기호 · 주소 · 코드는 그대로
  assert.equal(toEditorMarkdown('집 <!-- id:1 --> <b>a</b> 1 < 2 <https://a.com> `<i>`'), '집 &lt;!-- id:1 --> &lt;b>a&lt;/b> 1 < 2 <https://a.com> `<i>`')

  // 편집기가 저장한 본문(제목 · 사진 · 목록 사이 빈 줄)에서도 연결 항목이 그 장소 아래로 모임
  const place = { id: 'p1', timestamp: '2026-12-28T09:15:00', category: 'location', title: '카페' }
  const pay = { id: 'e1', timestamp: '2026-12-28T09:18:00', source: 'card', title: '커피', amount: 5000 }
  const nested = nestLinkedEventLines(
    '## 1. 카페 [09:15]\n\n![a](/api/photos/1)\n\n- [09:20] **메모**\n\n글\n\n- [09:18] **커피** (5,000원)',
    new Map([['e1', 'p1']]),
    new Map([['p1', place], ['e1', pay]])
  )
  assert.equal(nested, '## 1. 카페 [09:15]\n\n![a](/api/photos/1)\n\n- [09:18] **커피** (5,000원)\n- [09:20] **메모**\n\n글')
})

const syncState = ({ mine = [], others = [], groups = [] } = {}) => {
  const byUid = items => new Map(items.map(item => [item.uid, item]))
  return { mine: byUid(mine), others: byUid(others), groups: byUid(groups), merged: new Map() }
}
const syncPlace = (uid, name, over = {}) =>
  ({ uid, baseUid: null, name, address: '', lat: 37.5, lng: 127, radius: 30, source: 'custom', editedAt: 100, deleted: false, ...over })
const placeFile = (places, groups = []) => parsePlaceFile(JSON.stringify({ v: 1, writer: 'app', places, groups }))
const changeTypes = changes => changes.map(c => `${c.type}:${(c.place || c.group || c).uid}`)
const SYNC_NOW = 1_798_617_600_000

test('place sync: reads the example shared with the app, ignoring its scope', () => {
  const file = parsePlaceFile(readFileSync(new URL('../docs/place-sync-example.json', import.meta.url), 'utf8'))
  assert.deepEqual(file.places.map(p => p.uid), ['sys-book', 'sys-park', 'my-book', 'my-home', 'web-cafe', 'old-gym', 'app-cafe'])
  assert.equal(file.skipped, 1)
  assert.equal(file.uids.size, 8)
  const state = syncState()
  const changes = mergePlaceFile(state, file, SYNC_NOW)
  assert.deepEqual(changeTypes(changes), ['insertPlace:sys-book', 'insertPlace:sys-park', 'insertPlace:my-book', 'insertPlace:my-home', 'insertPlace:web-cafe', 'insertGroup:web-group'])
  // 볼 수 없는 원본에는 연결하지 않음
  assert.equal(state.mine.get('my-book').baseUid, null)
  assert.deepEqual(mergePlaceFile(state, file, SYNC_NOW), [])
})

test('place sync: rejects unknown files and skips wrong items only', () => {
  for (const raw of ['', '[]', 'null', '<html>', '{"places":[]}', '{"v":2,"places":[]}']) assert.equal(parsePlaceFile(raw), null, raw)
  const ok = { uid: 'u', name: '집', lat: 37, lng: 127, radius: 30, editedAt: 1 }
  assert.equal(placeFile([ok]).places.length, 1)
  for (const wrong of [{ uid: '' }, { name: ' ' }, { name: '가'.repeat(201) }, { lat: 137 }, { lat: null }, { lng: '127' }, { radius: 5 }, { radius: 2000 }]) {
    const file = placeFile([{ ...ok, ...wrong }, { ...ok, uid: 'v' }])
    assert.deepEqual([file.places.map(p => p.uid), file.skipped], [['v'], 1], JSON.stringify(wrong))
  }
})

test('place sync: the later edit wins, and GLog wins a tie', () => {
  const merge = (row, item) => {
    const state = syncState({ mine: [row] })
    return [changeTypes(mergePlaceFile(state, placeFile([item]), SYNC_NOW)), state.mine.get('a')]
  }
  assert.equal(merge(syncPlace('a', '집'), syncPlace('a', '우리 집', { editedAt: 101 }))[1].name, '우리 집')
  assert.deepEqual(merge(syncPlace('a', '집'), syncPlace('a', '우리 집'))[0], [])
  assert.deepEqual(merge(syncPlace('a', '집'), syncPlace('a', '우리 집', { editedAt: 99 }))[0], [])
  // 삭제도 나중 것을 씀
  assert.deepEqual(merge(syncPlace('a', '집'), { uid: 'a', editedAt: 99, deleted: true })[0], [])
  assert.deepEqual(merge(syncPlace('a', '집'), { uid: 'a', editedAt: 101, deleted: true })[0], ['deletePlace:a'])
  assert.equal(merge(syncPlace('a', '집', { deleted: true }), syncPlace('a', '집', { editedAt: 101 }))[1].deleted, false)
  assert.deepEqual(merge(syncPlace('a', '집', { deleted: true }), syncPlace('a', '집', { editedAt: 99 }))[0], [])
  // 5분 넘게 앞선 시계는 지금으로
  assert.equal(merge(syncPlace('a', '집'), syncPlace('a', '새 이름', { editedAt: SYNC_NOW + 10 * 60_000 }))[1].editedAt, SYNC_NOW)
  assert.equal(merge(syncPlace('a', '집'), syncPlace('a', '새 이름', { editedAt: SYNC_NOW + 60_000 }))[1].editedAt, SYNC_NOW + 60_000)
  // 파일에 없다고 지우지 않음
  assert.deepEqual(mergePlaceFile(syncState({ mine: [syncPlace('a', '집')] }), placeFile([]), SYNC_NOW), [])
})

test('place sync: the same place made on both sides becomes one with GLog\'s number', () => {
  const state = syncState({ mine: [syncPlace('web', '카페')], others: [syncPlace('sys', '공원', { lat: 37.6 })] })
  const file = placeFile([
    syncPlace('x', '카페', { lat: 37.5001 }), syncPlace('y', '공원', { lat: 37.6 }), syncPlace('z', '카페', { lat: 37.7 }), syncPlace('sys', '남의 번호', { editedAt: 999 })
  ], [{ uid: 'g', name: '그룹', items: ['x', 'y', 'z', 'nope'], editedAt: 5 }])
  assert.deepEqual(changeTypes(mergePlaceFile(state, file, SYNC_NOW)), ['mergePlace:x', 'mergePlace:y', 'insertPlace:z', 'insertGroup:g'])
  assert.deepEqual(state.groups.get('g').items, ['web', 'sys', 'z'])
  assert.deepEqual(mergePlaceFile(state, file, SYNC_NOW), [])

  const out = buildPlaceFile(state, { sharedUids: [] })
  assert.deepEqual(out.places.filter(p => p.mergedInto).map(p => [p.uid, p.mergedInto, p.deleted]), [['x', 'web', true], ['y', 'sys', true]])
  // 합친 자리의 시스템 장소는 고르지 않았어도 보냄
  assert.deepEqual(out.places.filter(p => p.scope === 'system').map(p => p.uid), ['sys'])
})

test('place sync: a renamed original keeps one rename, taken from the later edit', () => {
  const sys = syncPlace('sys', '교보문고')
  const added = syncState({ others: [sys] })
  assert.deepEqual(changeTypes(mergePlaceFile(added, placeFile([syncPlace('app', '교보', { baseUid: 'sys' })]), SYNC_NOW)), ['insertPlace:app'])
  assert.equal(added.mine.get('app').baseUid, 'sys')

  const both = syncState({ others: [sys], mine: [syncPlace('web', '교보점', { baseUid: 'sys' })] })
  const changes = mergePlaceFile(both, placeFile([syncPlace('app', '교보', { baseUid: 'sys', editedAt: 200 })]), SYNC_NOW)
  assert.deepEqual(changeTypes(changes), ['mergePlace:app', 'updatePlace:web'])
  assert.deepEqual([both.mine.get('web').name, both.mine.get('web').baseUid], ['교보', 'sys'])

  // 원래 이름으로 또 넣어도 고쳐 둔 내 장소로 봄
  const again = syncState({ others: [sys], mine: [syncPlace('web', '교보점', { baseUid: 'sys', editedAt: 300 })] })
  assert.deepEqual(changeTypes(mergePlaceFile(again, placeFile([syncPlace('app', '교보문고')]), SYNC_NOW)), ['mergePlace:app'])
  assert.equal(again.mine.get('web').name, '교보점')
})

test('place sync: groups are taken whole, and same-named groups are joined', () => {
  const group = (uid, name, items, editedAt = 100, deleted = false) => ({ uid, name, items, editedAt, deleted })
  const places = [syncPlace('a', '가'), syncPlace('b', '나', { lat: 38 })]
  const merge = (rows, incoming) => {
    const state = syncState({ mine: places, groups: rows })
    const changes = mergePlaceFile(state, placeFile(places, incoming), SYNC_NOW)
    return [changeTypes(changes), state.groups]
  }
  assert.deepEqual(merge([group('g', '그룹', ['a'])], [group('g', '새 이름', ['b'], 101)])[1].get('g').items, ['b'])
  assert.deepEqual(merge([group('g', '그룹', ['a'])], [group('g', '새 이름', ['b'], 100)])[0], [])
  assert.deepEqual(merge([group('g', '그룹', ['a'])], [group('g', '', [], 101, true)])[1].get('g').deleted, true)
  const [types, groups] = merge([group('web', '그룹', ['a'])], [group('app', '그룹', ['b'], 50)])
  assert.deepEqual(types, ['updateGroup:web'])
  assert.deepEqual(groups.get('web').items, ['a', 'b'])
  // 지운 그룹의 이름은 새 그룹이 쓸 수 있음
  assert.deepEqual(merge([group('old', '그룹', ['a'])], [group('new', '그룹', ['b']), group('old', '', [], 101, true)])[0], ['updateGroup:old', 'insertGroup:new'])
})

test('place sync: glog.json holds my places, chosen shared places and their originals only', () => {
  const state = syncState({
    mine: [syncPlace('b', '교보', { baseUid: 'sys1', lat: 37.12345678 }), syncPlace('a', '지운 곳', { deleted: true })],
    others: [syncPlace('sys1', '교보문고'), syncPlace('sys2', '공원'), syncPlace('sys3', '역'), syncPlace('sys4', '절')],
    groups: [{ uid: 'g', name: '그룹', items: ['sys3', 'b'], editedAt: 7, deleted: false }]
  })
  const out = buildPlaceFile(state, { sharedUids: ['sys2'] })
  assert.deepEqual(out.places.map(p => `${p.scope}:${p.uid}`), ['system:sys1', 'system:sys2', 'system:sys3', 'personal:a', 'personal:b'])
  assert.deepEqual(out.places[3], { uid: 'a', scope: 'personal', editedAt: 100, deleted: true })
  assert.equal(out.places[4].lat, 37.123457)
  assert.deepEqual(out.groups, [{ uid: 'g', scope: 'personal', name: '그룹', items: ['b', 'sys3'], editedAt: 7 }])
  // 앱도 이 파일을 읽을 수 있고, 자기 파일만 앱 파일로 봄
  assert.equal(parsePlaceFile(JSON.stringify(out)).skipped, 0)
  assert.deepEqual(['app-14f53158.json', 'glog.json', 'old/app-1.json', 'x-app-1.json'].map(name => isAppPlaceFile(`gtrace/places/${name}`, 'gtrace/places/')), [true, false, false, false])
})

test('sync webhook: app place files start a place sync, glog.json does not', () => {
  const folders = { track: ['gtrace/gps/'], photos: ['gtrace/photos/'], memos: ['gtrace/message/'] }
  const resolve = keys => resolveSyncWebhookSources(undefined, { objects: keys.map(key => ({ key })) }, folders, 'gtrace/places/')
  assert.deepEqual(resolve(['gtrace/places/app-14f53158.json', 'gtrace/gps/2026/12/a.jsonl']), ['places', 'track'])
  assert.deepEqual(resolve(['gtrace/places/glog.json']), [])
})

test('trace: reads the app day files strictly', () => {
  assert.deepEqual(parseTraceKey('gtrace/trace/2026/12/2026-12-30-ab12cd34.jsonl'), { date: '2026-12-30', device: 'ab12cd34' })
  assert.equal(parseTraceKey('gtrace/trace/2026/12/readme.md'), null)
  const visit = { v: 1, id: 'v1', type: 'visit', start: '2026-12-30T09:00:00+09:00', end: '2026-12-30T10:00:00+09:00', minutes: 60, name: '회사', lat: 37.1, lng: 127.1, messages: ['m1'], photos: [{ key: 'photos/a.jpg', name: 'a.jpg' }, { key: '../b.jpg' }] }
  const [entry] = parseTraceJsonl(`${JSON.stringify(visit)}\n`)
  assert.equal(entry.name, '회사')
  assert.deepEqual(entry.messages, ['m1'])
  assert.deepEqual(entry.photos.map(p => p.key), ['photos/a.jpg'])
  assert.deepEqual(parseTraceJsonl(''), [])
  // 한 줄이라도 못 읽으면 그날을 바꾸지 않음
  assert.throws(() => parseTraceJsonl(`${JSON.stringify(visit)}\n{"v":2}`))
  assert.equal(traceActivityType('driving'), 'IN_PASSENGER_VEHICLE')
  assert.equal(traceActivityType('walking'), 'WALKING')
})

test('trace: finds the visit that replaces an older one', () => {
  const span = (id, startMs, endMs) => ({ id, startMs, endMs })
  const visits = [span('a', 0, 60), span('b', 60, 200)]
  assert.equal(findSameVisit(span('x', 5, 55), visits), 'a')
  assert.equal(findSameVisit(span('x', 50, 180), visits), 'b')
  assert.equal(findSameVisit(span('x', 300, 400), visits), null)
})

test('journalSync renames only the reflected line', () => {
  const from = { id: 'memo_1', timestamp: '2026-12-30T12:10:00+09:00', title: 'KB국민카드 5,000원 결제' }
  const line = formatJournalEventLine(from)
  const content = `아침 산책\n${line}\nKB국민카드 이야기`
  const next = renameEventLine(content, from, { ...from, title: '스타벅스' })
  assert.match(next, /스타벅스/)
  assert.ok(next.startsWith('아침 산책\n') && next.endsWith('\nKB국민카드 이야기'))
  assert.equal(renameEventLine('다른 글', from, { ...from, title: 'x' }), '다른 글')
})

test('timeline: app visits stay as sent and guessed links are ignored', () => {
  const row = (id, title, ts, end, extra = {}) => ({
    id, journal_date: '2026-12-30', timestamp: ts, source: 'gps_tracker', category: 'location', title, description: '', amount: 0,
    lat: 37.5, lng: 127, user_id: 'A', metadata_json: JSON.stringify({ endTime: end }), ...extra
  })
  const list = refineTimelineEvents([
    row('trace_1', '회사', '2026-12-30T09:00:00+09:00', '2026-12-30T10:00:00+09:00'),
    row('trace_2', '회사', '2026-12-30T10:00:00+09:00', '2026-12-30T10:03:00+09:00'),
    row('memo_1', '메모', '2026-12-30T09:30:00+09:00', null, { source: 'memo', category: 'custom', node_event_id: 'trace_1', node_link_source: 'auto' }),
    row('memo_2', '메모 둘', '2026-12-30T09:40:00+09:00', null, { source: 'memo', category: 'custom', node_event_id: 'trace_1', node_link_source: 'app' })
  ])
  assert.deepEqual(list.map(e => e.id), ['trace_1', 'memo_1', 'memo_2', 'trace_2'])
  assert.equal(list.find(e => e.id === 'memo_1').node_event_id, null)
  assert.equal(list.find(e => e.id === 'memo_2').node_event_id, 'trace_1')
})

test('GPS 경로: 여러 점이 튀었다 돌아온 구간과 제자리 흔들림을 빼고 속도를 채움', () => {
  let id = 0
  const pt = (time, lat, lng, accuracy, speed = null) => ({ id: ++id, time: `2026-12-30T${time}Z`, lat, lng, accuracy, altitude: 60, speed, battery: 80, device: 'a' })
  const track = buildGpsTrack([
    pt('07:27:33', 37.261032, 127.039528, 30),
    pt('07:28:34', 37.256689, 127.036802, 41),
    pt('07:29:39', 37.2685, 127.00601, 86),
    pt('07:30:41', 37.271251, 127.014992, 43),
    pt('07:31:43', 37.261114, 127.039734, 93),
    pt('07:32:46', 37.247858, 127.029492, 43, 54)
  ])
  assert.deepEqual(track.map(p => p.id), [1, 2, 5, 6])
  assert.equal(track[0].from, null)
  assert.equal(track[1].speedEstimated, true)
  assert.ok(track[1].speedKmh > 25 && track[1].speedKmh < 40)
  // 기기가 잰 속도(km/h)는 바꾸지 않음
  assert.equal(track[3].speedKmh, 54)
  assert.equal(track[3].speedEstimated, false)
  assert.equal(fastestPoint(track).id, 6)

  const still = buildGpsTrack([pt('01:00:00', 37.5, 127, 20), pt('01:10:00', 37.5001, 127.0001, 60), pt('03:00:00', 37.6, 127, 20)])
  assert.equal(still[1].hopMeters, 0)
  assert.equal(still[1].speedKmh, 0)
  assert.equal(still[2].isGap, true)
  assert.equal(still[2].speedKmh, null)

  // 기기가 다르면 서로 잇지 않음
  const two = buildGpsTrack([pt('01:00:00', 37.5, 127, 20), { ...pt('01:01:00', 37.6, 127, 20), device: 'b' }])
  assert.ok(two.every(p => p.from === null))
})

test('GPS 이동 요약: 앱이 나눈 이동을 수단별로 더하고, 없으면 경로로 계산', () => {
  const move = (activity_type, distance_meters, duration_minutes) => ({ is_activity: true, activity_type, distance_meters, duration_minutes })
  const summary = summarizeMoves([
    move('IN_BUS', 1000, 5), move('WALKING', 500, 10), move('IN_BUS', 2000, 7),
    { is_activity: false, activity_type: null, distance_meters: null, duration_minutes: 60 }
  ], [])
  assert.equal(summary.meters, 3500)
  assert.equal(summary.minutes, 22)
  assert.equal(summary.stayMinutes, 60)
  assert.deepEqual(summary.modes[0], { type: 'IN_BUS', meters: 3000, minutes: 12 })

  const base = { accuracy: 10, altitude: null, speed: null, battery: null, device: '' }
  const track = buildGpsTrack([
    { ...base, id: 1, time: '2026-12-30T01:00:00Z', lat: 37.5, lng: 127 },
    { ...base, id: 2, time: '2026-12-30T01:10:00Z', lat: 37.51, lng: 127 }
  ])
  const fallback = summarizeMoves([], track)
  assert.equal(Math.round(fallback.meters / 100), 11)
  assert.equal(fallback.minutes, 10)
  assert.deepEqual(fallback.modes, [])
  assert.deepEqual([6.9, 7, 30, 80].map(speedBandOf), ['walk', 'slow', 'city', 'fast'])
})

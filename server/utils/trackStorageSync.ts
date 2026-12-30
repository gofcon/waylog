import { relaySyncSchema } from '#shared/schemas/settings'
import { isOwnedByFolderKind, parseTrackJsonl, type StoredTrackPoint } from '#shared/utils/storageFolders'
import type { SqlArg, WaylogDb } from './db'
import { syncGpsPoints } from './gpsSync'
import { getS3ObjectText, listS3Objects, type S3ListedObject } from './s3Client'
import { fileFingerprint, getProcessedFiles, markFilesProcessed, requireUserStorage } from './userStorage'

const MAX_TRACK_FILES = 60
const INSERT_BATCH_SIZE = 200

function fallbackDeviceFromKey(key: string): string {
  // 예: files/track/2026/12/2026-12-26-a1b2c3d4.jsonl → a1b2c3d4
  const base = key.split('/').pop() || ''
  const m = base.match(/^\d{4}-\d{2}-\d{2}-([^.]+)\.jsonl$/i)
  return m?.[1] || 'gtrace'
}

export interface TrackStorageSyncOptions {
  date?: string
  all?: boolean
  /** 새 좌표를 넣은 뒤 방문/이동 타임라인 정제(syncGpsPoints)까지 바로 실행할지 (기본 true) */
  runGpsSync?: boolean
}

export interface TrackStorageSyncResult {
  success: boolean
  folder: string
  totalFiles: number
  changedFiles: number
  parsedPoints: number
  insertedPoints: number
  skippedPoints: number
  eventsCreated: number
  eventsUpdated: number
  message: string
}

/**
 * 개인 저장소의 GPS 트랙 폴더(files/track 등)에서 GTrace 위치 JSONL 파일을 읽어
 * gps_points 에 중복 없이(external_id 기준) 적재하고, 필요 시 방문/이동 타임라인까지 정제한다.
 * - OwnTracks 기기 등록 없이 user_id 만으로 소유자를 확정한다.
 */
export async function syncTrackFromStorage(
  db: WaylogDb,
  userId: string,
  options: TrackStorageSyncOptions = {}
): Promise<TrackStorageSyncResult> {
  const storage = await requireUserStorage(db, userId)
  const trackFolders = storage.folderLists.track
  const folder = trackFolders.join(', ')

  if (!trackFolders.length) {
    return {
      success: true,
      folder: '',
      totalFiles: 0,
      changedFiles: 0,
      parsedPoints: 0,
      insertedPoints: 0,
      skippedPoints: 0,
      eventsCreated: 0,
      eventsUpdated: 0,
      message: 'GPS 트랙 폴더가 지정되지 않았습니다. 설정 > 개인 저장소에서 트랙 폴더를 지정해 주세요.'
    }
  }

  const listedMap = new Map<string, S3ListedObject>()
  for (const dir of trackFolders) {
    const res = await listS3Objects(storage.s3, dir, { maxObjects: 5000 })
    for (const obj of res.objects) {
      if (!/\.jsonl$/i.test(obj.key)) continue
      if (!isOwnedByFolderKind(obj.key, 'track', storage.folderLists)) continue
      if (options.date && !obj.key.includes(options.date)) continue
      listedMap.set(obj.key, obj)
    }
  }

  const jsonlFiles = Array.from(listedMap.values()).sort((a, b) => a.key.localeCompare(b.key))
  const force = Boolean(options.all || options.date)
  const processed = force ? new Map<string, string>() : await getProcessedFiles(db, userId, 'track')
  const changed = jsonlFiles
    .filter(o => processed.get(o.key) !== fileFingerprint(o))
    .slice(0, MAX_TRACK_FILES)

  if (!changed.length) {
    let eventsCreated = 0
    let eventsUpdated = 0
    if (options.runGpsSync !== false) {
      const gpsRes = await syncGpsPoints(
        relaySyncSchema.parse(options.date ? { date: options.date } : {}),
        { userId }
      )
      eventsCreated = gpsRes.eventsCreated || 0
      eventsUpdated = gpsRes.eventsUpdated || 0
    }
    const syncedNote = (eventsCreated > 0 || eventsUpdated > 0)
      ? ` · 타임라인 반영 +${eventsCreated}/갱신 ${eventsUpdated}`
      : ' · 이미 최신 상태입니다'
    return {
      success: true,
      folder,
      totalFiles: jsonlFiles.length,
      changedFiles: 0,
      parsedPoints: 0,
      insertedPoints: 0,
      skippedPoints: 0,
      eventsCreated,
      eventsUpdated,
      message: jsonlFiles.length
        ? `GPS 트랙 폴더(${folder})에 새로 바뀐 파일이 없습니다 (파일 ${jsonlFiles.length}개${syncedNote})`
        : `GPS 트랙 폴더(${folder})에 .jsonl 파일이 없습니다.`
    }
  }

  const now = Date.now()
  let parsedPoints = 0
  const beforeRow = await db.get<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM gps_points WHERE user_id = ? AND source = \'tracker\'',
    [userId]
  )
  const beforeCount = Number(beforeRow?.cnt || 0)
  const succeededFiles: { key: string, etag: string, size: number }[] = []

  for (const file of changed) {
    let text: string
    try {
      const obj = await getS3ObjectText(storage.s3, file.key)
      text = obj.text
    } catch (err: unknown) {
      console.warn(`[track storage] ${file.key} 읽기 실패:`, getErrorMessage(err))
      continue
    }

    const fallbackDevice = fallbackDeviceFromKey(file.key)
    const points: StoredTrackPoint[] = parseTrackJsonl(text, fallbackDevice)
    parsedPoints += points.length

    for (let i = 0; i < points.length; i += INSERT_BATCH_SIZE) {
      const chunk = points.slice(i, i + INSERT_BATCH_SIZE)
      const statements: { sql: string, args: SqlArg[] }[] = chunk.map(pt => ({
        sql: `
          INSERT OR IGNORE INTO gps_points (
            source, timestamp, lat, lng, accuracy, altitude, speed, battery,
            device_id, raw_json, user_id, external_id, created_at
          ) VALUES ('tracker', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        args: [
          Date.parse(pt.timestamp),
          pt.lat,
          pt.lng,
          pt.accuracy,
          pt.altitude,
          pt.speed,
          pt.battery,
          pt.deviceId,
          pt.rawJson,
          userId,
          pt.externalId,
          now
        ]
      }))
      await db.batch(statements)
    }

    succeededFiles.push({
      key: file.key,
      etag: fileFingerprint(file),
      size: file.size
    })
  }

  const afterRow = await db.get<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM gps_points WHERE user_id = ? AND source = \'tracker\'',
    [userId]
  )
  const insertedPoints = Math.max(0, Number(afterRow?.cnt || 0) - beforeCount)

  if (succeededFiles.length) {
    await markFilesProcessed(db, userId, 'track', succeededFiles)
  }

  let eventsCreated = 0
  let eventsUpdated = 0
  if (options.runGpsSync !== false && (insertedPoints > 0 || options.date)) {
    const gpsRes = await syncGpsPoints(
      relaySyncSchema.parse(options.date ? { date: options.date } : {}),
      { userId }
    )
    eventsCreated = gpsRes.eventsCreated || 0
    eventsUpdated = gpsRes.eventsUpdated || 0
  }

  const skippedPoints = Math.max(0, parsedPoints - insertedPoints)
  const message = insertedPoints > 0
    ? `GPS 트랙 ${changed.length}개 파일에서 신규 좌표 ${insertedPoints}건 적재 (중복 ${skippedPoints}건, 방문/이동 +${eventsCreated}/갱신 ${eventsUpdated})`
    : `GPS 트랙 ${changed.length}개 파일 확인 완료 (신규 좌표 없음, 중복 ${skippedPoints}건)`

  return {
    success: true,
    folder,
    totalFiles: jsonlFiles.length,
    changedFiles: changed.length,
    parsedPoints,
    insertedPoints,
    skippedPoints,
    eventsCreated,
    eventsUpdated,
    message
  }
}

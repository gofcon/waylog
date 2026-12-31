import { createHash } from 'node:crypto'
import type { PlaceSyncReport } from '#shared/types/domain'
import { joinStorageFolder } from '#shared/utils/storageFolders'
import {
  buildPlaceFile, GLOG_PLACE_FILE, isAppPlaceFile, mergePlaceFile, parsePlaceFile, PLACES_FOLDER,
  type PlaceSyncChange, type PlaceSyncState, type SyncedGroup, type SyncedPlace
} from '#shared/utils/placeSync'
import type { SqlArg, WaylogDb } from './db'
import { clearMemoryCache } from './geocoding'
import { DEFAULT_LOCATION_RADIUS_METERS, formatCoordKey } from './locationMatcher'
import {
  deletePlaceStatements, insertPlaceStatement, loadMemberOrgIds, loadVisibleGroups, PLACE_SELECT_SQL, PRIVATE_ORG_ID, renameVisitsStatement, type PlaceRow
} from './placeStore'
import { runInBackground } from './runInBackground'
import { getS3ObjectText, listS3Objects, putS3Object } from './s3Client'
import { SYSTEM_LOCATION_SQL_EXPR } from './security'
import { fileFingerprint, getProcessedFiles, getUserStorage, getUserStorageRow, markFilesProcessed, type UserStorage } from './userStorage'

const CHUNK = 200
const MAX_APP_FILE_BYTES = 10 * 1024 * 1024
/** user_storage_files 의 kind. places: 읽은 앱 파일과 쓴 glog.json, places_merged: 합친 앱의 장소, places_status: 마지막 결과 */
const FILE_KIND = 'places'
const MERGED_KIND = 'places_merged'
const STATUS_KIND = 'places_status'

type Statement = { sql: string, args: SqlArg[] }

/** 앱에 보낼 시스템 장소 (user_storages.place_groups_json) */
export interface PlaceSendSelection {
  /** 시스템 그룹의 uid */
  groups: string[]
  /** 어느 시스템 그룹에도 없는 장소도 보냄 */
  ungrouped: boolean
}

export function parsePlaceSendSelection(json?: string | null): PlaceSendSelection {
  try {
    const value = JSON.parse(json || '{}')
    return {
      groups: Array.isArray(value?.groups) ? value.groups.filter((uid: unknown) => typeof uid === 'string') : [],
      ungrouped: value?.ungrouped === true
    }
  } catch {
    return { groups: [], ungrouped: false }
  }
}

export const placesFolderOf = (rootFolder?: string | null) => joinStorageFolder(rootFolder, PLACES_FOLDER)

/* ── DB 읽기 ─────────────────────────────── */

const toSyncedPlace = (row: PlaceRow & { deleted_at?: number | null }): SyncedPlace => ({
  uid: row.uid!,
  baseUid: row.base_uid || null,
  name: row.title,
  address: row.address || '',
  lat: Number(row.lat),
  lng: Number(row.lng),
  radius: Number(row.radius) || DEFAULT_LOCATION_RADIUS_METERS,
  source: row.source,
  editedAt: Number(row.edited_at ?? row.updated_at),
  deleted: Boolean(row.deleted_at)
})

interface LoadedState extends PlaceSyncState {
  /** 남의 장소의 id. 내 장소는 uid 로 찾음 */
  otherIds: Map<string, number>
  /** 앱에 보낼 남의 장소 */
  sharedUids: Set<string>
}

async function loadState(db: WaylogDb, userId: string, selection: PlaceSendSelection): Promise<LoadedState> {
  const orgIds = await loadMemberOrgIds(db, userId)
  const orgSql = orgIds.length ? ` OR lc.organization_id IN (${orgIds.map(() => '?').join(', ')})` : ''
  const [mineRows, otherRows, groupRows, itemRows, mergedRows, systemGroups] = await Promise.all([
    db.all<PlaceRow & { deleted_at: number | null }>('SELECT * FROM location_cache WHERE user_id = ? AND uid IS NOT NULL', [userId]),
    db.all<PlaceRow>(
      `${PLACE_SELECT_SQL} WHERE lc.uid IS NOT NULL AND lc.deleted_at IS NULL AND lc.user_id != ? AND (${SYSTEM_LOCATION_SQL_EXPR}${orgSql})`,
      [userId, ...orgIds]
    ),
    db.all<{ id: number, uid: string, name: string, edited_at: number, deleted_at: number | null }>(
      'SELECT id, uid, name, edited_at, deleted_at FROM place_groups WHERE user_id = ?', [userId]
    ),
    db.all<{ group_id: number, uid: string }>(
      `SELECT i.group_id, lc.uid FROM place_group_items i
       JOIN location_cache lc ON lc.id = i.location_id
       JOIN place_groups g ON g.id = i.group_id
       WHERE g.deleted_at IS NULL AND lc.deleted_at IS NULL AND lc.uid IS NOT NULL`
    ),
    db.all<{ object_key: string, etag: string, size: number }>(
      'SELECT object_key, etag, size FROM user_storage_files WHERE user_id = ? AND kind = ?', [userId, MERGED_KIND]
    ),
    loadVisibleGroups(db, userId).then(rows => rows.filter(g => g.is_system))
  ])

  const mine = new Map(mineRows.map(row => [row.uid!, toSyncedPlace(row)]))
  const others = new Map<string, SyncedPlace>()
  const otherIds = new Map<string, number>()
  const orgSet = new Set(orgIds)
  const sharedUids = new Set<string>()
  for (const row of otherRows) {
    // 같은 번호가 내 장소에도 있으면 내 장소로 봄
    if (mine.has(row.uid!)) continue
    // 남의 장소의 base_uid 는 그 사람의 것이라 넘기지 않음
    others.set(row.uid!, { ...toSyncedPlace(row), baseUid: null })
    otherIds.set(row.uid!, Number(row.id))
    if (orgSet.has(row.organization_id)) sharedUids.add(row.uid!)
  }

  const itemsByGroup = new Map<number, string[]>()
  for (const { group_id: id, uid } of itemRows) {
    if (!mine.has(uid) && !others.has(uid)) continue
    const items = itemsByGroup.get(Number(id))
    if (items) items.push(uid)
    else itemsByGroup.set(Number(id), [uid])
  }
  const groups = new Map(groupRows.map((row): [string, SyncedGroup] => [row.uid, {
    uid: row.uid,
    name: row.name,
    items: row.deleted_at ? [] : itemsByGroup.get(Number(row.id)) ?? [],
    editedAt: Number(row.edited_at),
    deleted: Boolean(row.deleted_at)
  }]))

  const selected = new Set(selection.groups)
  const grouped = new Set<string>()
  for (const group of systemGroups) {
    for (const uid of itemsByGroup.get(Number(group.id)) ?? []) {
      grouped.add(uid)
      if (selected.has(group.uid)) sharedUids.add(uid)
    }
  }
  if (selection.ungrouped) {
    for (const uid of others.keys()) if (!grouped.has(uid)) sharedUids.add(uid)
  }

  return {
    mine, others, otherIds, groups, sharedUids,
    merged: new Map(mergedRows.map(row => [row.object_key, { into: row.etag, editedAt: Number(row.size) }]))
  }
}

/* ── 합친 결과를 DB 에 ─────────────────────────────── */

async function applyChanges(db: WaylogDb, userId: string, changes: PlaceSyncChange[], state: LoadedState): Promise<void> {
  const now = Date.now()
  const statements: Statement[] = []
  const useInsteadOfBase = (place: SyncedPlace) => {
    if (place.baseUid) statements.push(renameVisitsStatement({ fromUid: place.baseUid, toUid: place.uid, title: place.name, userId }))
  }
  const itemStatement = (groupUid: string, uid: string): Statement => {
    const otherId = state.otherIds.get(uid)
    const groupSql = '(SELECT id FROM place_groups WHERE user_id = ? AND uid = ?)'
    return otherId === undefined
      ? {
          sql: `INSERT OR IGNORE INTO place_group_items (group_id, location_id) SELECT ${groupSql}, id FROM location_cache WHERE user_id = ? AND uid = ?`,
          args: [userId, groupUid, userId, uid]
        }
      : { sql: `INSERT OR IGNORE INTO place_group_items (group_id, location_id) VALUES (${groupSql}, ?)`, args: [userId, groupUid, otherId] }
  }

  for (const change of changes) {
    if (change.type === 'deletePlace') {
      // 그 사이 웹에서 더 나중에 고쳤으면 지우지 않음
      const rows = await db.all<PlaceRow>(
        'SELECT id, uid, base_uid, user_id FROM location_cache WHERE user_id = ? AND uid = ? AND deleted_at IS NULL AND COALESCE(edited_at, 0) <= ?',
        [userId, change.uid, change.editedAt]
      )
      statements.push(...await deletePlaceStatements(db, rows, change.editedAt))
    } else if (change.type === 'mergePlace') {
      statements.push({
        sql: `INSERT INTO user_storage_files (user_id, kind, object_key, etag, size, processed_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
              ON CONFLICT(user_id, kind, object_key) DO UPDATE SET etag = excluded.etag, size = excluded.size`,
        args: [userId, MERGED_KIND, change.uid, change.into, change.editedAt]
      })
    } else if (change.type === 'insertPlace') {
      const { place } = change
      statements.push(insertPlaceStatement({
        uid: place.uid, userId, baseUid: place.baseUid, coordKey: formatCoordKey(place.lat, place.lng, 5), lat: place.lat, lng: place.lng,
        title: place.name, address: place.address, source: place.source, radius: place.radius, editedAt: place.editedAt
      }, now))
      useInsteadOfBase(place)
    } else if (change.type === 'updatePlace') {
      const { place, previous } = change
      statements.push({
        sql: `UPDATE location_cache
              SET base_uid = ?, coord_key = ?, lat = ?, lng = ?, title = ?, address = ?, source = ?, radius = ?, updated_at = ?, edited_at = ?, deleted_at = NULL
              WHERE user_id = ? AND uid = ? AND COALESCE(edited_at, 0) <= ?`,
        args: [
          place.baseUid, formatCoordKey(place.lat, place.lng, 5), place.lat, place.lng, place.name, place.address, place.source, place.radius,
          now, place.editedAt, userId, place.uid, place.editedAt
        ]
      })
      if (previous.name !== place.name) {
        statements.push(renameVisitsStatement({ fromUid: place.uid, toUid: place.uid, title: place.name, userId }))
      }
      if (previous.deleted || previous.baseUid !== place.baseUid) useInsteadOfBase(place)
    } else if (change.type === 'insertGroup') {
      const { group } = change
      statements.push(
        {
          sql: 'INSERT INTO place_groups (uid, user_id, organization_id, name, edited_at) VALUES (?, ?, ?, ?, ?)',
          args: [group.uid, userId, PRIVATE_ORG_ID, group.name, group.editedAt]
        },
        ...group.items.map(uid => itemStatement(group.uid, uid))
      )
    } else {
      const { group, previous } = change
      const removed = previous.items.filter(uid => !group.items.includes(uid))
      statements.push(
        {
          sql: 'UPDATE place_groups SET name = ?, edited_at = ?, deleted_at = ? WHERE user_id = ? AND uid = ?',
          args: [group.name, group.editedAt, group.deleted ? group.editedAt : null, userId, group.uid]
        },
        ...removed.map((uid): Statement => {
          const otherId = state.otherIds.get(uid)
          return {
            sql: `DELETE FROM place_group_items WHERE group_id = (SELECT id FROM place_groups WHERE user_id = ? AND uid = ?)
                  AND location_id = ${otherId === undefined ? '(SELECT id FROM location_cache WHERE user_id = ? AND uid = ?)' : '?'}`,
            args: otherId === undefined ? [userId, group.uid, userId, uid] : [userId, group.uid, otherId]
          }
        }),
        ...group.items.filter(uid => !previous.items.includes(uid)).map(uid => itemStatement(group.uid, uid))
      )
    }
  }
  // 도중에 끊겨도 같은 파일을 다시 합치면 이어짐
  for (let i = 0; i < statements.length; i += CHUNK) await db.batch(statements.slice(i, i + CHUNK))
}

/* ── glog.json ─────────────────────────────── */

const hash = (algorithm: 'sha256' | 'md5', value: string) => createHash(algorithm).update(value).digest('hex')

/**
 * 내용이 바뀌었을 때만 씀
 * @param listedEtag 방금 목록에서 본 파일의 etag. 없으면 null, 목록을 보지 않았으면 생략
 * @returns 썼는지
 */
async function putPlaceFile(db: WaylogDb, userId: string, storage: UserStorage, state: LoadedState, listedEtag?: string | null): Promise<boolean> {
  const key = `${placesFolderOf(storage.rootFolder)}${GLOG_PLACE_FILE}`
  const file = buildPlaceFile(state, { sharedUids: state.sharedUids })
  const contentHash = hash('sha256', JSON.stringify([storage.s3.endpoint, storage.s3.bucket, file]))
  const [oldHash, oldMd5] = ((await getProcessedFiles(db, userId, FILE_KIND)).get(key) ?? '').split(':')
  if (!oldHash && file.places.length === 0 && file.groups.length === 0) return false
  // 두 곳에서 동시에 써서 옛 내용이 남았으면 다시 씀 (R2 의 etag 는 내용의 md5)
  const isStale = listedEtag === null || Boolean(listedEtag && /^[0-9a-f]{32}$/.test(listedEtag) && listedEtag !== oldMd5)
  if (oldHash === contentHash && !isStale) return false

  const { places, groups, ...head } = file
  const body = JSON.stringify({ ...head, writtenAt: Date.now(), places, groups })
  await putS3Object(storage.s3, key, Buffer.from(body, 'utf8'), 'application/json; charset=utf-8')
  await markFilesProcessed(db, userId, FILE_KIND, [{ key, etag: `${contentHash}:${hash('md5', body)}`, size: Buffer.byteLength(body) }])
  return true
}

/* ── 실행 ─────────────────────────────── */

async function saveReport(db: WaylogDb, userId: string, report: PlaceSyncReport): Promise<PlaceSyncReport> {
  await db.run(
    `INSERT INTO user_storage_files (user_id, kind, object_key, etag, size, processed_at) VALUES (?, ?, '', ?, 0, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id, kind, object_key) DO UPDATE SET etag = excluded.etag, processed_at = CURRENT_TIMESTAMP`,
    [userId, STATUS_KIND, JSON.stringify(report)]
  )
  return report
}

export async function getPlaceSyncReport(db: WaylogDb, userId: string): Promise<PlaceSyncReport | null> {
  const row = await db.get<{ etag: string }>('SELECT etag FROM user_storage_files WHERE user_id = ? AND kind = ?', [userId, STATUS_KIND])
  try {
    return row ? JSON.parse(row.etag) : null
  } catch {
    return null
  }
}

const isAdminUser = async (db: WaylogDb, userId: string) =>
  (await db.get<{ admin_yn: string | null }>('SELECT admin_yn FROM user WHERE id = ?', [userId]))?.admin_yn?.toUpperCase() === 'Y'

/**
 * 앱 파일을 합치고 glog.json 을 씀
 * - 관리자의 장소는 모두 시스템 장소라 내 장소를 주고받을 수 없음
 * - 저장소 오류는 결과에 남기고 그대로 던짐
 */
export async function syncPlaceFiles(db: WaylogDb, userId: string): Promise<PlaceSyncReport> {
  const report: PlaceSyncReport = { status: 'ok', at: Date.now(), added: 0, updated: 0, removed: 0, merged: 0, groups: 0, skipped: 0, badFiles: 0, written: false }
  if (await isAdminUser(db, userId)) return { ...report, status: 'admin' }
  const row = await getUserStorageRow(db, userId)
  const storage = await getUserStorage(db, userId)
  if (!row || !storage) return { ...report, status: 'noStorage' }

  try {
    const folder = placesFolderOf(storage.rootFolder)
    const { objects } = await listS3Objects(storage.s3, folder)
    const processed = await getProcessedFiles(db, userId, FILE_KIND)
    const changed = objects.filter(o => isAppPlaceFile(o.key, folder) && processed.get(o.key) !== fileFingerprint(o))
    const selection = parsePlaceSendSelection(row.place_groups_json)
    let state = await loadState(db, userId, selection)

    const read: { key: string, etag: string, size: number }[] = []
    const changes: PlaceSyncChange[] = []
    for (const object of changed) {
      const file = object.size > MAX_APP_FILE_BYTES ? null : parsePlaceFile((await getS3ObjectText(storage.s3, object.key)).text)
      if (!file) {
        report.badFiles++
        continue
      }
      report.skipped += file.skipped
      changes.push(...mergePlaceFile(state, file, Date.now()))
      read.push({ key: object.key, etag: fileFingerprint(object), size: object.size })
    }
    if (changes.length > 0) {
      await applyChanges(db, userId, changes, state)
      clearMemoryCache()
      const count = (type: PlaceSyncChange['type']) => changes.filter(c => c.type === type).length
      report.added = count('insertPlace')
      report.updated = count('updatePlace')
      report.removed = count('deletePlace')
      report.merged = count('mergePlace')
      report.groups = count('insertGroup') + count('updateGroup')
      state = await loadState(db, userId, selection)
    }
    await markFilesProcessed(db, userId, FILE_KIND, read)

    if (storage.readOnly) report.status = 'readOnly'
    else {
      const glog = objects.find(o => o.key === `${folder}${GLOG_PLACE_FILE}`)
      report.written = await putPlaceFile(db, userId, storage, state, glog ? glog.etag ?? '' : null)
    }
    return await saveReport(db, userId, report)
  } catch (err: unknown) {
    await saveReport(db, userId, { ...report, status: 'failed' })
    throw err
  }
}

/** 웹에서 내 장소·그룹을 고친 뒤 glog.json 만 다시 씀. 응답을 기다리게 하지 않음 */
export async function writePlaceFileInBackground(db: WaylogDb, actor: { userId: string, isAdmin?: boolean }): Promise<void> {
  if (actor.isAdmin) return
  await runInBackground('place file', async () => {
    const row = await getUserStorageRow(db, actor.userId)
    const storage = row && await getUserStorage(db, actor.userId)
    if (!storage || storage.readOnly) return
    await putPlaceFile(db, actor.userId, storage, await loadState(db, actor.userId, parsePlaceSendSelection(row.place_groups_json)))
  })
}

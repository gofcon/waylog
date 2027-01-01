import { distanceMeters } from './geo.ts'

/**
 * 앱(GTrace)과 장소를 맞추는 저장소 파일의 형식과 합치는 규칙. 순수 함수만 (tests/ 에서 바로 불러 씀)
 * - {루트}/places/glog.json 은 GDiary 만, {루트}/places/app-<기기>.json 은 그 폰만 씀. 서로의 파일은 읽기만 함
 * - 규칙은 앱의 PlaceFile.kt · PlaceMerge.kt 와 같아야 함
 */

export const PLACES_FOLDER = 'places/'
/** GTrace 앱이 이 이름으로 읽으므로 앱과 함께가 아니면 바꾸지 않음 */
export const GDIARY_PLACE_FILE = 'glog.json'

/** 뜻이 바뀌는 변경 때만 올림 */
const VERSION = 1
const MAX_NAME = 200
const MAX_ADDRESS = 500
const MAX_UID = 64
const DEFAULT_RADIUS = 30
/** 이보다 앞선 시각은 시계가 틀린 것으로 보고 지금으로 바꿈 */
const CLOCK_SLACK_MS = 5 * 60 * 1000

export interface SyncedPlace {
  uid: string
  /** 이름을 고친 원본 */
  baseUid: string | null
  name: string
  address: string
  lat: number
  lng: number
  radius: number
  source: string
  editedAt: number
  deleted: boolean
}

export interface SyncedGroup {
  uid: string
  name: string
  /** 장소 uid 목록 */
  items: string[]
  editedAt: number
  deleted: boolean
}

/** 이미 있는 장소와 같아 만들지 않은 앱의 장소 */
export interface MergedPlace {
  into: string
  /** 합칠 때 앱에 적혀 있던 고친 시각. 앱은 그 뒤에 고친 값이면 남길 장소로 옮김 */
  editedAt: number
}

export interface PlaceSyncState {
  /** 내 장소 (삭제 표시 포함) */
  mine: Map<string, SyncedPlace>
  /** 볼 수 있는 남의 장소: 시스템 장소, 조직에 공유된 장소 */
  others: Map<string, SyncedPlace>
  /** 내 그룹 (삭제 표시 포함) */
  groups: Map<string, SyncedGroup>
  merged: Map<string, MergedPlace>
}

export type PlaceSyncChange
  = | { type: 'insertPlace', place: SyncedPlace }
    | { type: 'updatePlace', place: SyncedPlace, previous: SyncedPlace }
    | { type: 'deletePlace', uid: string, editedAt: number }
    | { type: 'mergePlace', uid: string, into: string, editedAt: number }
    | { type: 'insertGroup', group: SyncedGroup }
    | { type: 'updateGroup', group: SyncedGroup, previous: SyncedGroup }

export interface ParsedPlaceFile {
  places: SyncedPlace[]
  groups: SyncedGroup[]
  /** 값이 틀려 건너뛴 것까지, 파일에 적힌 모든 장소 번호 */
  uids: Set<string>
  skipped: number
}

/** 앱이 쓰는 파일인지. glog.json 과 하위 폴더의 파일은 아님 */
export function isAppPlaceFile(key: string, placesFolder: string): boolean {
  return key.startsWith(placesFolder) && /^app-[\w-]+\.json$/.test(key.slice(placesFolder.length))
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const time = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)
const uidOf = (value: unknown) => {
  const uid = text(value)
  return uid && uid.length <= MAX_UID ? uid : null
}
const objects = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(v => (v && typeof v === 'object' ? v as Record<string, unknown> : {})) : []

function toPlace(o: Record<string, unknown>): SyncedPlace | null {
  const uid = uidOf(o.uid)
  if (!uid) return null
  const editedAt = time(o.editedAt)
  if (o.deleted === true) {
    return { uid, baseUid: null, name: '', address: '', lat: 0, lng: 0, radius: DEFAULT_RADIUS, source: 'custom', editedAt, deleted: true }
  }
  const name = text(o.name)
  const { lat, lng, radius = DEFAULT_RADIUS } = o
  if (!name || name.length > MAX_NAME) return null
  if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180) || (lat === 0 && lng === 0)) return null
  if (typeof radius !== 'number' || !(radius >= 10 && radius <= 1000)) return null
  return {
    uid,
    baseUid: uidOf(o.baseUid),
    name,
    address: (text(o.address) ?? '').slice(0, MAX_ADDRESS),
    lat: round6(lat),
    lng: round6(lng),
    radius: Math.round(radius),
    source: (text(o.source) ?? 'custom').slice(0, 20),
    editedAt,
    deleted: false
  }
}

function toGroup(o: Record<string, unknown>): SyncedGroup | null {
  const uid = uidOf(o.uid)
  const deleted = o.deleted === true
  const name = text(o.name) ?? ''
  if (!uid || (!deleted && (!name || name.length > MAX_NAME))) return null
  const items = Array.isArray(o.items) ? o.items.map(uidOf).filter((v): v is string => Boolean(v)) : []
  return { uid, name, items: [...new Set(items)], editedAt: time(o.editedAt), deleted }
}

function uniqueByUid<T extends { uid: string }>(items: (T | null)[]): T[] {
  const map = new Map<string, T>()
  for (const item of items) if (item && !map.has(item.uid)) map.set(item.uid, item)
  return [...map.values()]
}

/**
 * 앱 파일 읽기. 모르는 형식이면 null, 틀린 항목은 건너뜀
 * - scope 에 무엇이 적혀 있든 보지 않음. 부르는 쪽은 항상 저장소 주인의 내 장소로 저장함
 */
export function parsePlaceFile(raw: string): ParsedPlaceFile | null {
  let root: Record<string, unknown>
  try {
    root = JSON.parse(raw)
  } catch {
    return null
  }
  if (!root || typeof root !== 'object' || root.v !== VERSION) return null
  const rawPlaces = objects(root.places)
  const rawGroups = objects(root.groups)
  const places = uniqueByUid(rawPlaces.map(toPlace))
  const groups = uniqueByUid(rawGroups.map(toGroup))
  return {
    places,
    groups,
    uids: new Set(rawPlaces.map(o => uidOf(o.uid)).filter((v): v is string => Boolean(v))),
    skipped: rawPlaces.length - places.length + rawGroups.length - groups.length
  }
}

const sameContent = (a: SyncedPlace, b: SyncedPlace) =>
  a.name === b.name && a.address === b.address && a.radius === b.radius && a.source === b.source && a.baseUid === b.baseUid
  && round6(a.lat) === round6(b.lat) && round6(a.lng) === round6(b.lng)

const isSamePlace = (a: SyncedPlace, b: SyncedPlace) =>
  a.name === b.name && distanceMeters(a.lat, a.lng, b.lat, b.lng) <= Math.max(a.radius, b.radius)

const sameItems = (a: string[], b: string[]) => a.length === b.length && a.every(uid => b.includes(uid))

/**
 * 앱 파일을 합침. state 도 함께 바뀌므로 여러 파일을 이어서 합칠 수 있음
 * - 나중에 고친 쪽을 씀. 시각이 같은데 내용이 다르면 GDiary 쪽을 그대로 둠
 * - 파일에 없다고 지우지 않음
 */
export function mergePlaceFile(state: PlaceSyncState, file: ParsedPlaceFile, now: number): PlaceSyncChange[] {
  const { mine, others, groups, merged } = state
  const changes: PlaceSyncChange[] = []
  const timeOf = (editedAt: number) => (editedAt > now + CLOCK_SLACK_MS ? now : editedAt)

  const overrideOf = (baseUid: string | null, exceptUid?: string) =>
    baseUid ? [...mine.values()].find(p => !p.deleted && p.baseUid === baseUid && p.uid !== exceptUid) : undefined

  const update = (previous: SyncedPlace, place: SyncedPlace) => {
    mine.set(place.uid, place)
    changes.push({ type: 'updatePlace', place, previous })
  }

  // ── 장소 ──
  // 삭제를 먼저 해, 지운 장소가 붙들던 원본을 새 장소가 쓸 수 있게 함
  for (const { uid, editedAt } of file.places.filter(p => p.deleted)) {
    const row = mine.get(uid)
    const at = timeOf(editedAt)
    if (!row || row.deleted || at < row.editedAt) continue
    mine.set(uid, { ...row, deleted: true, editedAt: at })
    changes.push({ type: 'deletePlace', uid, editedAt: at })
  }

  const onlyHere = [...mine.values()].filter(p => !p.deleted && !file.uids.has(p.uid))
  const othersByName = new Map<string, SyncedPlace[]>()
  for (const place of others.values()) othersByName.set(place.name, [...(othersByName.get(place.name) ?? []), place])

  /** 양쪽에서 따로 만든 같은 장소 */
  const findTwin = (place: SyncedPlace): SyncedPlace | undefined => {
    const own = onlyHere.find(p => (place.baseUid && p.baseUid === place.baseUid) || isSamePlace(p, place))
    if (own) return mine.get(own.uid)
    // 원본의 이름을 고쳐 쓰고 있으면 고친 내 장소와 같은 곳
    for (const other of othersByName.get(place.name) ?? []) {
      if (other.uid === place.baseUid || !isSamePlace(other, place)) continue
      const override = overrideOf(other.uid)
      if (!override) return other
      if (!file.uids.has(override.uid)) return override
    }
    return undefined
  }

  for (const place of file.places) {
    // 이미 합친 번호는 앱이 다음에 읽고 정리함. 남의 장소와 같은 번호는 받지 않음
    if (place.deleted || merged.has(place.uid) || others.has(place.uid)) continue
    const at = timeOf(place.editedAt)
    const row = mine.get(place.uid)
    const canLink = (baseUid: string | null) => Boolean(baseUid && others.has(baseUid) && !overrideOf(baseUid, place.uid))

    if (row) {
      if (at <= row.editedAt) continue
      const baseUid = place.baseUid === row.baseUid || !place.baseUid || canLink(place.baseUid) ? place.baseUid : row.baseUid
      const next = { ...place, baseUid, editedAt: at }
      if (row.deleted && overrideOf(baseUid, place.uid)) next.baseUid = null
      if (row.deleted || !sameContent(row, next)) update(row, next)
      else if (at === place.editedAt) update(row, { ...row, editedAt: at })
      continue
    }

    const twin = findTwin(place)
    if (twin) {
      merged.set(place.uid, { into: twin.uid, editedAt: at })
      changes.push({ type: 'mergePlace', uid: place.uid, into: twin.uid, editedAt: at })
      const current = mine.get(twin.uid)
      const next = { ...place, uid: twin.uid, baseUid: twin.baseUid, editedAt: at }
      if (current && at > current.editedAt && !sameContent(current, next)) update(current, next)
      continue
    }
    const next = { ...place, baseUid: canLink(place.baseUid) ? place.baseUid : null, editedAt: at }
    mine.set(next.uid, next)
    changes.push({ type: 'insertPlace', place: next })
  }

  // ── 그룹 ── 그룹 단위로 나중 것을 씀
  const resolve = (uid: string): string | null => {
    const target = merged.get(uid)?.into ?? uid
    const own = mine.get(target)
    if (own) return own.deleted ? null : target
    return others.has(target) ? target : null
  }
  const itemsOf = (group: SyncedGroup) =>
    [...new Set(group.items.map(resolve).filter((uid): uid is string => Boolean(uid)))]
  const nameOwner = (name: string, exceptUid: string) =>
    [...groups.values()].find(g => !g.deleted && g.name === name && g.uid !== exceptUid)
  const updateGroup = (previous: SyncedGroup, group: SyncedGroup) => {
    groups.set(group.uid, group)
    changes.push({ type: 'updateGroup', group, previous })
  }
  const listed = new Set(file.groups.map(g => g.uid))

  // 지운 그룹과 이름을 바꾼 그룹이 이름을 비켜 준 뒤 새 그룹을 넣음
  const known = file.groups.filter(g => groups.has(g.uid)).sort((a, b) => Number(b.deleted) - Number(a.deleted))
  // 두 그룹이 이름을 주고받았으면 두 번째에 모두 들어감
  for (const group of [...known, ...known]) {
    const row = groups.get(group.uid)!
    const at = timeOf(group.editedAt)
    if (at <= row.editedAt) continue
    if (group.deleted) {
      if (!row.deleted) updateGroup(row, { ...row, items: [], deleted: true, editedAt: at })
      continue
    }
    const items = itemsOf(group)
    if (!row.deleted && row.name === group.name && sameItems(row.items, items)) {
      if (at === group.editedAt) updateGroup(row, { ...row, editedAt: at })
    } else if (!nameOwner(group.name, group.uid)) {
      updateGroup(row, { ...group, items, editedAt: at })
    }
  }
  for (const group of file.groups) {
    if (group.deleted || groups.has(group.uid)) continue
    const items = itemsOf(group)
    const twin = nameOwner(group.name, group.uid)
    if (!twin) {
      const next = { ...group, items, editedAt: timeOf(group.editedAt) }
      groups.set(next.uid, next)
      changes.push({ type: 'insertGroup', group: next })
      continue
    }
    // 양쪽에서 따로 만든 같은 이름의 그룹: GDiary 의 그룹에 모음. 앱은 같은 이름을 보고 GDiary 의 번호로 바꿈
    if (listed.has(twin.uid)) continue
    const both = [...new Set([...twin.items, ...items])]
    if (both.length > twin.items.length) updateGroup(twin, { ...twin, items: both, editedAt: Math.max(now, twin.editedAt + 1) })
  }
  return changes
}

export interface PlaceFileSelection {
  /** 앱에 보낼 남의 장소. 내 장소의 원본과 내 그룹에 든 장소는 적지 않아도 함께 보냄 */
  sharedUids: Iterable<string>
}

const byUid = (a: { uid: string }, b: { uid: string }) => (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0)

/** glog.json 의 내용. 같은 상태면 항상 같은 글자가 나옴 (쓴 시각은 쓰는 쪽에서 붙임) */
export function buildPlaceFile({ mine, others, groups, merged }: PlaceSyncState, { sharedUids }: PlaceFileSelection) {
  const placeJson = (scope: 'system' | 'personal', p: SyncedPlace) => ({
    uid: p.uid,
    scope,
    ...(p.deleted
      ? { editedAt: p.editedAt, deleted: true }
      : {
          ...(p.baseUid ? { baseUid: p.baseUid } : {}),
          name: p.name.slice(0, MAX_NAME),
          address: p.address,
          lat: round6(p.lat),
          lng: round6(p.lng),
          radius: Math.max(10, Math.min(1000, Math.round(p.radius))),
          source: p.source,
          editedAt: p.editedAt
        })
  })

  const own = [...mine.values()].sort(byUid)
  const myGroups = [...groups.values()].sort(byUid)
  const shared = new Set<string>(sharedUids)
  for (const place of own) if (!place.deleted && place.baseUid) shared.add(place.baseUid)
  for (const group of myGroups) if (!group.deleted) group.items.forEach(uid => shared.add(uid))
  for (const { into } of merged.values()) shared.add(into)

  return {
    v: VERSION,
    writer: 'glog',
    places: [
      ...[...others.values()].filter(p => shared.has(p.uid)).sort(byUid).map(p => placeJson('system', p)),
      ...own.map(p => placeJson('personal', p)),
      ...[...merged].filter(([uid]) => !mine.has(uid)).map(([uid, m]) => ({ uid, scope: 'personal' as const, editedAt: m.editedAt, deleted: true, mergedInto: m.into })).sort(byUid)
    ],
    groups: myGroups.map(g => ({
      uid: g.uid,
      scope: 'personal' as const,
      name: g.name,
      ...(g.deleted ? { deleted: true } : { items: [...g.items].sort() }),
      editedAt: g.editedAt
    }))
  }
}

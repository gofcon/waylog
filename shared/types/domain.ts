export interface Journal {
  date: string
  title: string
  content: string
  weather: string
  mood: string
  tags: string
  user_id?: string | null
  created_at?: string
  updated_at?: string
  isNew?: boolean
}

export interface EventPhoto {
  id: string
  event_id: string
  journal_date: string
  url: string
  original_name: string
  mime_type: string
  file_size?: number
  lat?: number | null
  lng?: number | null
  taken_at?: string | null
  caption?: string
  storage_type?: 's3' | 's3_ref' | string
  external_path?: string | null
  created_at?: string
  /** 사진 소유자 (NULL = 레거시) */
  user_id?: string | null
  /** 조직 공유 여부 (1 = 공유, 기본값) */
  is_shared?: number
}

/** 방문 노드에 연결된 메시지·카드내역·메모 요약 */
export interface NodeLinkedItem {
  id: string
  source: string
  category: string
  timestamp: string
  title: string
  amount?: number | null
  node_link_source?: string | null
}

export interface TimelineEvent {
  /** 일기 화면에서 이 기록을 모아 보여줄 장소 노드 ID (조회 시 계산) */
  journal_node_id?: string | null
  /** 연결된 방문 노드 ID (메시지·카드내역·메모) · 연결 방식 'auto' | 'manual' */
  node_event_id?: string | null
  node_link_source?: string | null
  /** 연결된 장소 이름 (조회 시 계산) */
  node_title?: string | null
  /** 이 방문 노드에 연결된 기록 (조회 시 계산) */
  linked_items?: NodeLinkedItem[]
  id: string
  journal_date: string
  timestamp: string
  source: string
  category: string
  title: string
  custom_title?: string | null
  description?: string | null
  amount?: number | null
  lat?: number | null
  lng?: number | null
  metadata_json?: string | null
  metadata?: Record<string, unknown>
  is_hidden?: number
  is_applied?: number
  /** 메모·지출 등의 조직 공유 여부 (1 = 공유) */
  is_shared?: number | null
  /** 현재 사용자가 수정·삭제·위치 이동할 수 있는지 (목록 API 가 채움) */
  can_modify?: boolean
  user_id?: string | null
  device_id?: string | null
  user_name?: string | null
  user_email?: string | null
  user_image?: string | null
  device_name?: string | null
  device_color?: string | null
  activity_node_number?: number | null
  is_start?: boolean
  is_end?: boolean
  duration_minutes?: number | null
  is_activity?: boolean
  activity_type?: string | null
  distance_meters?: number | null
  photos?: EventPhoto[]
}

export interface RefinedTimelineEvent {
  /** 이 노드에 병합된 원본 노드 ID (중복 제거·인접 동일 장소 병합) */
  merged_node_ids?: string[]
  /** 연결된 방문 노드 ID (메시지·카드내역·메모) · 연결 방식 'auto' | 'manual' */
  node_event_id?: string | null
  node_link_source?: string | null
  /** 연결된 장소 이름 (조회 시 계산) */
  node_title?: string | null
  /** 이 방문 노드에 연결된 기록 (조회 시 계산) */
  linked_items?: NodeLinkedItem[]
  id: string
  journal_date: string
  timestamp: string
  source: string
  category: string
  title: string
  custom_title?: string | null
  display_title: string
  description?: string | null
  amount?: number | null
  lat?: number | null
  lng?: number | null
  metadata_json?: string | null
  is_hidden: number
  is_applied?: number
  is_shared?: number | null
  /** 현재 사용자가 수정·삭제·위치 이동·공유 설정할 수 있는지 (본인·본인 기기 기록) */
  can_modify?: boolean
  duration_minutes: number | null
  is_activity: boolean
  activity_type: string | null
  distance_meters: number | null
  is_visit: boolean
  is_path: boolean
  journal_content?: string | null
  journal_title?: string | null
  isIncludedInJournal?: boolean
  hasJournal?: boolean
  journalTitle?: string | null
  user_id?: string | null
  device_id?: string | null
  user_name?: string | null
  user_image?: string | null
  device_name?: string | null
  device_color?: string | null
  photos?: EventPhoto[]
}

export interface FamilyMember {
  id: string
  name: string
  email?: string
  image?: string | null
  role?: string
  admin_yn?: 'Y' | 'N'
  color?: string | null
  device_name?: string | null
  device_count?: number
}

export interface ActivitiesApiResponse {
  totalCount: number
  filteredCount: number
  activities: RefinedTimelineEvent[]
  allDates: string[]
  /** 날짜별 원본 기록 개수 (정교화 전) */
  dateCounts?: Record<string, number>
  selectedDate: string
  /** 구간 조회 시작일 (단일 날짜면 null) */
  rangeFrom?: string | null
  familyMembers: FamilyMember[]
  activeOrgId: string | null
}

export interface UserDevice {
  id: string
  user_id: string
  organization_id?: string | null
  owntracks_username: string
  device_id: string
  tracker_id?: string
  device_name: string
  color?: string
  /** OwnTracks 수신 토큰 (본인 기기만, 미발급이면 null) */
  ingest_token?: string | null
  user_name?: string | null
  user_image?: string | null
  created_at?: string
  updated_at?: string
}

export interface DeviceSignal {
  key: string
  tid: string
  tidUpper: string
  username: string
  deviceId: string
  battery: number | null
  lat: number
  lng: number
  timestamp: string
  timestampKst: string
  timeAgo: string
  isRegistered: boolean
  matchedDevice: {
    id: string
    name: string
    userName?: string | null
    color?: string | null
  } | null
}

export interface DevicesApiResponse {
  currentUser: { id: string, name?: string, email?: string, image?: string | null } | null
  myDevices: UserDevice[]
  allDevices: UserDevice[]
  familyMembers: FamilyMember[]
}

export interface DeviceSignalsApiResponse {
  success: boolean
  count?: number
  message?: string
  signals: DeviceSignal[]
  queryMatch?: {
    found: boolean
    message: string
    signal?: DeviceSignal
  } | null
}

export interface OrganizationSummary {
  id: string
  name: string
  slug: string
  role?: string
  logo?: string | null
}

export interface LocationCacheItem {
  id: number
  coord_key: string
  lat: number
  lng: number
  title: string
  address: string
  source: string
  radius?: number
  user_id?: string
  organization_id?: string | null
  /** 함께 가져온 장소 묶음 (예: 전통사찰) */
  group_name?: string | null
  owner_admin_yn?: 'Y' | 'N'
  scope?: 'personal' | 'org' | 'system'
  owntracks_export?: number
  owntracks_export_inherited?: boolean
  created_at?: string
  updated_at?: string
  distance_from_parent?: number
  children?: LocationCacheItem[]
  group_size?: number
}

/** 장소 묶음과 장소 수 (관리 화면) */
export interface PlaceGroupSummary {
  name: string
  count: number
}

/** 지도에 겹쳐 보는 장소 묶음 */
export interface MapPlaceGroup {
  name: string
  places: [title: string, lat: number, lng: number][]
}

export interface LocationCacheStats {
  totalCount: number
  kakaoCount: number
  osmCount: number
  customCount?: number
  personalCount?: number
  recentPlaces: LocationCacheItem[]
}

export interface LocationCachePageResponse {
  success: boolean
  list: LocationCacheItem[]
  total: number
  totalGroups?: number
  page: number
  limit: number
  totalPages: number
  currentUserId?: string | null
  activeOrgId?: string | null
  canShareWithOrg?: boolean
  isAdmin?: boolean
  adminYn?: 'Y' | 'N'
  isAuthenticated?: boolean
}

export interface SettingsFormState {
  chrome_enabled: boolean
  chrome_path: string
  kakao_api_key: string
  relay_url: string
  relay_token: string
  relay_last_synced_at: string
  relay_last_sync_count: string
}

export interface RuntimeInfoState {
  isVercel: boolean
  isCloudDb: boolean
  dbProvider: string
  dbTargetLabel: string
  s3Configured: boolean
  s3Bucket: string
}

export interface SecretStatusState {
  kakao_api_key: boolean
  relay_token: boolean
}

export interface EnvStatusState {
  kakao_api_key: boolean
  relay_url: boolean
  relay_token: boolean
}

export interface SyncWebhookStepResult {
  /** waiting: GPS 는 10분 간격으로 모아서 처리 */
  status: 'ok' | 'skipped' | 'waiting' | 'failed'
  count?: number
}

export type SyncWebhookResults = Partial<Record<'gps' | 'timeline' | 'photos' | 'memos' | 'test', SyncWebhookStepResult>>

export interface SyncWebhookState {
  configured: boolean
  token: string
  enabled: boolean
  lastReceivedAt: string | null
  receivedCount: number
  /** 뒤에서 동기화 실행 중 */
  running: boolean
  lastResult: SyncWebhookResults | null
}

/** 개인 저장소 (설정 > 개인 저장소). 비밀 키는 내려주지 않음 */
export interface GsyncStoredFolder {
  id?: string | null
  name: string
  kind: string
  category?: string | null
  path?: string | null
}

export interface UserStorageState {
  configured: boolean
  /** 연동 저장소 앱 방식 (기본 gsync, 독립 앱 gtrace) */
  provider: 'gsync' | 'gtrace'
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  hasSecret: boolean
  /** 비밀 키를 열 수 없음 (서버 비밀이 바뀜) → 다시 입력 필요 */
  secretUnreadable: boolean
  /** 읽기 전용 키 (gsync 에서 받음): 앱에서 사진을 올리지 못함 */
  readOnly: boolean
  /** gsync 연결 코드로 등록했으면 그 gsync 주소 */
  gsync: { url: string, linkedAt: string | null } | null
  /** GSync 가 내려준 원본 폴더 목록 캐시 */
  gsyncFolders: GsyncStoredFolder[]
  /** 관리자가 gsync 주소를 등록했는지 (GET /api/user/storage 에서만) */
  gsyncAvailable?: boolean
  /** 버킷 안의 루트 폴더 ('' = 버킷 맨 위). 아래 폴더들은 이 아래 경로 */
  rootFolder: string
  trackFolder: string
  timelineFolder: string
  photosFolder: string
  memosFolder: string
  draftsFolder: string
  /** 루트 폴더까지 붙인 실제 경로 */
  paths: { track: string, timeline: string, photos: string, memos: string, drafts: string }
  lastCheckedAt: string | null
  lastError: string | null
}

export interface UserStorageCheckResult {
  ok: boolean
  folders: {
    kind: 'track' | 'timeline' | 'photos' | 'memos'
    folder: string
    ok: boolean
    count: number
    truncated: boolean
    /** 최근 파일 (폴더 아래 경로, 최근 것부터) */
    latest: { key: string, size: number, lastModified: string | null }[]
    error?: string
  }[]
}

export interface S3CloudPhotoItem {
  key: string
  relPath: string
  fileName: string
  size: number
  lastModified: string | null
  previewUrl: string
  linked: boolean
  linkedPhotoId: string | null
  linkedEventId: string | null
  linkedJournalDate: string | null
  linkedEventTitle: string | null
  takenAt: string | null
}

export interface S3CloudPhotoListResponse {
  success: boolean
  s3Configured: boolean
  bucket: string
  prefix: string
  totalCount: number
  linkedCount: number
  unlinkedCount: number
  truncated: boolean
  items: S3CloudPhotoItem[]
}

export interface RelaySyncResponse {
  success: boolean
  totalPoints: number
  eventsCreated: number
  eventsUpdated?: number
  visitsCount: number
  activitiesCount: number
  pagesFetched?: number
  hasMore?: boolean
  latestTimestamp?: string
  latestTimestampKst?: string
  message: string
}

export interface RouteNodeBadgeInfo {
  index: number | null
  isStart: boolean
  isEnd: boolean
  totalInDay: number
  color: string
  badgeText: string
  label: string
  desc: string
  durationMinutes: number
  isActivity?: boolean
  shape?: 'square' | 'diamond' | 'circle'
  icon?: string
}

export interface HerePlaceInfo {
  title: string
  address: string
  source: string
  radius?: number
  distanceMeters: number
  fromCache: boolean
}

export interface HereLinkedItem {
  id: string
  journal_date: string
  source: string
  category: string
  timestamp: string
  title: string
  description: string
  amount: number | null
  metadata_json?: string | null
  node_link_source?: string | null
  visit_id?: string | null
  visit_title?: string | null
  distance_meters?: number | null
}

export interface HerePhotoRecord extends EventPhoto {
  visit_id?: string | null
  visit_title?: string | null
  distance_meters?: number | null
}

export interface HereVisitRecord {
  id: string
  journal_date: string
  timestamp: string
  end_time: string | null
  source: string
  display_title: string
  description: string
  duration_minutes: number | null
  distance_meters: number
  lat: number
  lng: number
  user_id?: string | null
  user_name?: string | null
  user_image?: string | null
  device_name?: string | null
  device_color?: string | null
  photos: EventPhoto[]
  linked_items: HereLinkedItem[]
}

export interface HereSummaryStats {
  totalVisits: number
  uniqueDays: number
  totalDurationMinutes: number
  totalPhotos: number
  totalLinkedItems: number
  totalAmount: number
  firstVisitAt: string | null
  lastVisitAt: string | null
}

export interface HereHistoryResponse {
  query: {
    lat: number
    lng: number
    radius: number
  }
  place: HerePlaceInfo | null
  stats: HereSummaryStats
  visits: HereVisitRecord[]
  photos: HerePhotoRecord[]
  nearbyItems: HereLinkedItem[]
}

/** 데이터 내보내기 API 키 항목 (키 자체는 발급할 때 한 번만 보여 줌) */
export interface ExportKeyItem {
  id: string
  /** 사용자가 붙인 용도 이름 (예: gsync, 백업 스크립트) */
  name: string
  /** 키 끝 4자리 */
  hint: string
  createdAt: string | null
  lastUsedAt: string | null
  useCount: number
}

/** 내 데이터 내보내기 API 키 목록 응답 */
export interface ExportKeyListResponse {
  keys: ExportKeyItem[]
  maxKeys: number
}

export interface DashboardDailyPoint {
  date: string
  label: string
  visits: number
  expense: number
  hasDiary: boolean
}

export interface DashboardTopPlace {
  title: string
  count: number
  lastDate: string
}

export interface DashboardCategoryExpense {
  category: string
  amount: number
  count: number
}

export interface DashboardRecentActivity {
  id: string
  date: string
  timestamp: string
  source: string
  category: string
  title: string
  amount: number | null
}

export interface DashboardApiResponse {
  range: { from: string, to: string, days: number }
  kpi: {
    visitCount: number
    uniquePlaces: number
    totalExpense: number
    photoCount: number
    diaryCount: number
    diaryStreak: number
    memoCount: number
    gpsPointCount: number
    maxAltitude: number | null
  }
  dailySeries: DashboardDailyPoint[]
  topPlaces: DashboardTopPlace[]
  expenseByCategory: DashboardCategoryExpense[]
  moodCounts: { mood: string, count: number }[]
  recentActivities: DashboardRecentActivity[]
}

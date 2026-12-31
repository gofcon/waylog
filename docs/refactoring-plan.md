# GLog (Waylog) 리팩터링 분석 및 작업계획

> 기준 커밋: `191b972` · 분석일: 2026-12-17 · 기준 규칙: `AGENTS.md`
> 현재 상태: `pnpm test` 통과(fail 0), `eslint` 0 errors / 9 warnings

## 0. 요약

| 우선순위 | 영역 | 핵심 문제 | 규모 |
|---|---|---|---|
| **P0** | 서버 보안 | 변경(POST/PUT/DELETE) API 다수가 인증 없음 + 비로그인 시 "관리자"로 간주 | 25개 엔드포인트 |
| **P0** | 데이터 모델 | `journals.date`가 PK → 다중 사용자 일기 충돌 | 스키마 마이그레이션 |
| P1 | 거대 컴포넌트 | 설정 섹션 4개가 1,000~2,200줄 | 4개 파일 |
| P1 | 서버 공통화 | 입력 검증 없음(`readBody` 37곳, 스키마 검증 0), 인증 헬퍼 혼용 | 서버 전반 |
| P2 | 테마 토큰 | 시맨틱 색상에 shade 직접 지정 565곳, 원시 팔레트 38곳 | 앱 전반 |
| P2 | i18n | 하드코딩 한글 UI 문자열 (`CalendarNav`, `nodeColor`, `useActivityTheme` 등) | 9개 파일 |
| P3 | 클라이언트 구조 | API 호출이 컴포넌트에 직접 산재, 거리 계산 함수 4중 중복 | 앱/서버 |

---

## 1. [P0] 서버 인증·권한 정비

### 문제
- 아래 엔드포인트는 `requireAuthSession` / `getOptionalSession` / `resolveLocationActor` / 토큰 검증 중 어느 것도 호출하지 않는다 (누구나 호출 가능).
  - 이벤트: `events/index.post`, `events/[id].put`, `events/[id].delete`, `events/batch-delete.post`
  - 일기: `journal/[date].post`, `export/markdown.get`
  - 사진: `photos/[id].get|patch|delete`, `photos/upload.post`, `photos/scan-folder.post`
  - 활동: `activities/apply.post`, `activities/unapply.post`
  - 설정/동기화: `settings/clear-cache.post`, `settings/test-kakao.post`, `sync/chrome.post`, `sync/expense-relay.post`, `sync/photo.post`, `sync/relay-test.post`, `sync/timeline-storage(.post|-presign.get)`, `user/devices/signals.get`
- `resolveLocationActor()`(`server/utils/security.ts:82`)는 **세션이 없으면 주 관리자 ID + `isAdmin: true`를 반환**한다. 이 함수를 쓰는 `settings/location-cache.*` 계열은 비로그인 요청도 관리자 권한으로 처리된다.
- 데이터 조회/삭제 시 `user_id` 소유권 조건이 없다 (예: `DELETE FROM event_photos WHERE id = ?`).
- 세션 조회 방식이 `auth.api.getSession` 직접 호출(7곳)과 `requireAuthSession`(25곳)으로 섞여 있다.

### 작업
1. **설계 결정 필요**: "로컬 단일 사용자 모드(Tauri/로컬 dev)"에서 비로그인 접근을 허용할지 여부를 runtimeConfig 플래그(예: `allowAnonymousLocal`)로 명시하고, Vercel 배포에서는 항상 차단.
2. `server/middleware/auth.ts` 추가: `/api/**` 기본 인증 필수, 예외 allowlist(`auth/**`, `health`, `auth/status`, 웹훅·OwnTracks처럼 **자체 토큰 검증**하는 경로)만 통과. 통과 시 `event.context.auth = { userId, orgId, isAdmin }` 주입.
3. 핸들러에서 `auth.api.getSession` 직접 호출 제거 → `event.context.auth` 또는 `requireAuthSession` 단일화.
4. 각 쿼리에 `user_id = ?`(또는 조직 범위) 소유권 조건 추가. 공용 헬퍼 `assertOwnsEvent(db, id, userId)`, `assertOwnsPhoto(...)`.
5. `sync/photo`, `sync/chrome`, `sync/expense-relay`는 웹훅 토큰(`user_*_webhooks`) 검증을 `timingSafeTokenEqual` 기반 공용 헬퍼 `requireWebhookToken(event, kind)`로 통일.

**완료 기준**: 비로그인 `curl`로 변경 API 호출 시 401, 다른 사용자 리소스 접근 시 404/403. `tests/`에 인증 회귀 테스트 추가.

## 2. [P0] 데이터 모델: 사용자별 일기

### 문제
- `journals`가 `date TEXT PRIMARY KEY` (`server/utils/db.ts:216`) → 같은 날짜의 일기를 사용자가 공유·덮어씀. `timeline_events.journal_date` FK도 날짜만 참조.
- `INSERT OR IGNORE INTO journals (date, ...)` 패턴이 여러 엔드포인트에 반복.

### 작업
1. `journals`를 `(user_id, date)` 복합 키로 마이그레이션 (`schema_migrations`에 버전 추가, 기존 데이터는 주 관리자 ID로 백필).
2. `timeline_events`는 FK 대신 `(user_id, journal_date)` 인덱스 + 애플리케이션 레벨 정합성(Turso 제약 고려).
3. `ensureJournal(db, userId, date)` 헬퍼로 `INSERT OR IGNORE` 중복 제거.
4. `server/utils/db.ts`(741줄)를 `db/client.ts` · `db/schema.ts` · `db/migrations/*.ts`로 분리.

**완료 기준**: 두 계정이 같은 날짜 일기를 각각 저장·조회 가능. 기존 로컬 DB 마이그레이션 테스트 통과.

## 3. [P1] 서버 공통화

1. **입력 검증**: `readBody` 37곳 → `readValidatedBody(event, schema.parse)` + `zod`(또는 `valibot`). 스키마는 `shared/schemas/*`에 두어 클라이언트 폼과 공유. `events/index.post.ts`의 수작업 `Number(...)`/null 처리 반복 제거.
2. **오류 메시지 i18n**: `statusMessage`에 한글/영문이 섞여 있음 → 코드(`statusMessage: 'PHOTO_NOT_FOUND'`) + 클라이언트에서 `toErrorMessage()`로 i18n 매핑.
3. **대형 핸들러 분리**: `sync/relay.post.ts`(714줄), `settings/import-places.post.ts`(424), `photos/scan-s3.post.ts`(418), `sync/whatsapp.post.ts`(400) → 핸들러는 파싱·인증·응답만, 로직은 `server/utils/` 서비스로.
4. **거리 계산 중복**: `useLeafletMap.ts`, `sync/relay.post.ts`, `photoMatcher.ts`, `timelineRefiner.ts`의 haversine → `shared/utils/geo.ts` 하나로.
5. **S3 presign**: `photos/presign.post.ts`, `sync/timeline-storage-presign.get.ts`가 `s3Client.ts` 헬퍼를 경유하도록 통일.

## 4. [P1] 거대 설정 컴포넌트 분해

| 파일 | 줄 수 | 분해 방향 |
|---|---|---|
| `settings/IntegrationsSection.vue` | 2,169 | 이미 `GBlockSection` 5개로 나뉨 → 섹션별 파일: `IntegrationsCloudPhoto.vue`, `IntegrationsExpense.vue`, `IntegrationsMessenger.vue`(WhatsApp/Telegram) 등. 샘플 CSV/알림 텍스트는 `app/data/integrationSamples.ts`로 |
| `settings/GeocodingSection.vue` | 1,598 | 캐시 목록/편집/공유를 하위 컴포넌트 + `useLocationCache()` 컴포저블 |
| `settings/DevicesSection.vue` | 1,151 | 기기 목록 / 등록 QR / OwnTracks 설정을 분리, `useDevices()` |
| `settings/LocationSyncSection.vue` | 1,003 | 동기화 소스별 하위 컴포넌트 |
| `activity/Workspace.vue` | 812 (script 663) | `confirm` 4회 + `$fetch` 6회 → `useActivityActions()` 컴포저블로 이동 |
| `pages/activity/photos.vue` | 744 | 필터/그리드/일괄작업 분리 |
| `AppUserMenu.vue` | 609 | 하위 메뉴 데이터화 (`items` 배열) |

원칙: 컴포넌트는 300줄 이하 목표, 상태·API는 `app/composables/use*.ts`, 반복 UI는 `items` 배열.

추가:
- `pages/settings.vue` 좌측 메뉴가 `UButton` + 수동 active 클래스 → `UNavigationMenu orientation="vertical"`로 교체.
- `GHint`(0곳), `GBlockConfirm` 미사용: 툴팁 아이콘·`description` 보조 문구를 `hint`/`tooltip` prop으로 정리.

## 5. [P2] 테마·색상 토큰

- 시맨틱 색상에 shade 직접 지정 **565곳** (`text-primary-500`, `text-primary-700 dark:text-primary-400` 등) → `text-primary`, `bg-primary/10`, `border-primary/30` 등 토큰으로. 라이트/다크 분기 클래스 제거.
- 원시 팔레트 사용:
  - `PhotoLightboxModal.vue`(20): 어두운 오버레이 → `bg-inverted`/`text-inverted` 계열.
  - `useActivityTheme.ts`(14): 사용자 선택 테마 색(`bg-orange-700` 등) — 사용자 커스텀 색이므로 예외로 두되, 클래스 대신 `--activity-color` CSS 변수 + `style` 바인딩으로 통일(`nodeColor.ts`와 같은 방식).
- 카드형 박스(`rounded-xl|2xl ... border`) 33곳 점검 → 카드 중첩 제거, `GBlockSection variant="plain"` 활용.

## 6. [P2] i18n 누락

| 파일 | 내용 | 조치 |
|---|---|---|
| `CalendarNav.vue` | "일기 작성됨", "미작성", "이벤트 N건", "캘린더", `YYYY년 M월 D일`, `toLocaleString()원` | `calendar.nav.*` 키 + `useFormat()`/`GTime` + 통화 포맷 |
| `useSelectedDate.ts` | `formattedKorean` | `useFormat()`로 교체, 이름 변경 |
| `utils/nodeColor.ts` | 이동수단 라벨 38개('차량','도보'...) | `labelKey: 'activity.transport.walking'` 로 바꾸고 표시 시 `t()` |
| `useActivityTheme.ts` | 테마명 '오렌지 (Orange)' 등 | `settings.appearance.activityTheme.*` |
| `useActivitySync.ts`, `usePhotoUpload.ts` | 오류 fallback 메시지 | `sync.*` / `photos.upload.*` 키 |
| `IntegrationsSection.vue` | 예시 CSV·알림 샘플 | 로케일별 샘플 데이터 파일로 분리(한국 결제앱 예시는 ko 전용 허용) |

추가로 서버 `statusMessage` 한글 문구는 §3-2에서 처리.

## 7. [P3] 클라이언트 구조

- `$fetch('/api/...')`가 컴포넌트에 직접 산재 (`organization/actions` 7곳, `location-cache` 5곳 등) → 도메인별 컴포저블(`useOrganization`, `useLocationCache`, `usePhotos`)로 모으고 오류는 `useNotify().fromError`로 일관 처리.
- `HeaderDateControl.vue`의 `sm:` 브레이크포인트 1곳 → `lg:` 2단계 규칙으로.
- eslint 경고 9건 정리(`lint:fix`로 7건 자동).

---

## 실행 순서 (PR 단위)

| # | PR | 의존 | 리스크 |
|---|---|---|---|
| 1 | 인증 미들웨어 + allowlist + 웹훅 토큰 헬퍼 (§1-1~2, 5) | – | 높음: 기존 클라이언트/Tauri 흐름 확인 필수 |
| 2 | 리소스 소유권 조건 + 인증 회귀 테스트 (§1-3~4) | 1 | 중 |
| 3 | `journals (user_id, date)` 마이그레이션 + `db.ts` 분리 (§2) | 2 | 높음: 운영 Turso 백업 후 진행 |
| 4 | zod 입력 검증 + 오류 코드화 + geo/S3 공용화 (§3) | 1 | 중 |
| 5 | `IntegrationsSection` 분해 | – | 낮음 |
| 6 | `Geocoding`/`Devices`/`LocationSync` 분해 + 설정 내비 `UNavigationMenu` | 5 | 낮음 |
| 7 | i18n 누락 정리 (§6) | – | 낮음 |
| 8 | 색상 토큰 일괄 정리 (§5) | 5,6 이후(충돌 방지) | 낮음, 시각 회귀 확인 |
| 9 | 클라이언트 API 컴포저블화·`Workspace`/`photos` 분해 (§7) | 6 | 낮음 |

PR 5·7은 서버 작업(1~4)과 파일이 겹치지 않아 병렬 진행 가능.

## 진행 현황 (브랜치 `refactor/nuxtbase-cleanup` → 이후 작업 브랜치 `refactor/followups`)

- [x] PR 5: `IntegrationsSection.vue` 2,169줄 → 부모 56줄 + `settings/integrations/{PlacesImport,Photos,Chrome,Expense,Memo}.vue`. 미사용 prop(`secretStatus`, `envStatus`) 제거
- [x] PR 7 (일부): `nodeColor.ts`(→ `activity.node.*`), `useActivitySync`/`usePhotoUpload` 오류 문구 i18n, `useActivityTheme`의 미사용 하드코딩 `name` 제거, 미사용 `CalendarNav.vue`·`formattedKorean` 삭제
- [x] eslint 경고 9 → 0, `HeaderDateControl`의 `sm:` → `lg:`
- [x] PR 1: `server/middleware/auth.ts` 전역 인증 + `server/utils/apiAccess.ts` 공개 경로 allowlist, `resolveLocationActor` 관리자 폴백 제거(401), 핸들러의 `auth.api.getSession` 직접 호출 → `requireAuthSession` 단일화(요청당 세션 1회 조회 캐시), `/api/health`는 비로그인 시 상태만 반환
  - 클라이언트: 앱 페이지 `definePageMeta({ auth: true })`, `/login` 페이지를 앱에서 재정의(Google + 이메일), 로그인 폼을 `AppLoginForm.vue`로 분리, 로그아웃 시 `/login` 이동
  - 테스트: 공개 경로 단위 테스트 + `server/api` 전체 라우트 스캔으로 공개 목록 고정
- [x] PR 2: 리소스 소유권 — 아래 "데이터 공유 규칙"을 따름
  - `server/utils/dataScope.ts`(`resolveDataScope`, `assertCanModifyEvents`, `assertCanViewEvents`, `requireModifiableEvent`, `requireViewableEvent`, `requirePhotoAccess`) + 순수 규칙 `dataScopeRules.ts`
  - 스키마 추가(NULL 허용, 데이터 변경 없음): `timeline_events.is_shared`, `event_photos.user_id`, `event_photos.is_shared`
  - 적용: 이벤트 수정/삭제/일괄삭제/위치변경, 일기 반영/취소(조회 권한), 사진 조회/수정/삭제/첨부, 자동 매칭 후보, 일기·활동·캘린더 조회, 사진 목록
  - UI: 기록 편집 모달에 "조직 구성원에게 공유" 스위치(메모·지출 등), 사진 뷰어에 공유 스위치
  - 장소: 등록·가져오기는 시스템 공용(대표 관리자 소유)으로 저장, 개인 장소 조직 공유는 등록한 본인이 가능
  - Telegram/WhatsApp 웹훅은 Secret 미설정 시 503으로 거부
  - 다른 조직의 "사용자 없는 기기 기록"이 보이던 기존 누수 수정 (테스트로 확인)

### 데이터 공유 규칙 (2026-12-18 결정)

| 구분 | 항목 | 조회 | 작성·수정·삭제 |
|---|---|---|---|
| 전체 공유 | 장소(설정 > 시스템 > 장소관리) | 모든 사용자 | 등록은 누구나(관리자 소유로 저장), 이름 변경은 개인 커스텀으로 별도 저장·우선 표시 |
| 조직 공유 | 방문 기록(timeline/owntracks) | 조직 구성원 | 본인만 |
| 개인·공유 가능 | 메모·지출(whatsapp/telegram/card/manual) | 본인, 공유 시 조직 구성원 (기본 비공유) | 본인만 |
| 개인·공유 가능 | 사진 | 본인, 공유 시 기록을 볼 수 있는 조직 구성원 (기본 공유) | 본인만 |
| 개인 전용 | 웹기록(chrome), 작성한 일기 | 본인만 | 본인만 |

- [x] PR 3: 일기 사용자별 분리
  - 새 테이블 `user_journals (user_id, date)` · `journal_applied_events (user_id, event_id)` (스키마 초기화에서 자동 생성, 추가만)
  - 기존 `journals`(date PK)는 `timeline_events.journal_date` FK 대상이라 PK 변경 대신 레거시 테이블로 유지 → 대규모 테이블 재구성 불필요
  - 레거시 본문·`is_applied`는 레거시 소유자(대표 관리자, 없으면 최초 가입자)에게만 보이는 호환 경로 → 마이그레이션 전에도 앱 정상 동작
  - `server/utils/journalStore.ts`: 조회·저장·본문 변환·사용자별 반영 상태 공통화. 일기 조회/저장, 활동, 캘린더, 내보내기, 반영/취소, 기록 수정·삭제 시 본문 동기화, Relay 자동 반영에 적용
  - 다른 구성원 기록을 반영/취소해도 그 기록(숨김·반영 상태)은 바뀌지 않음, 본문 동기화는 본인 일기만
  - 내보내기는 본인 일기 + 본인 기록만
  - 정리 마이그레이션 `scripts/migrate-journals-per-user.mjs` (dry-run 기본, `--apply`, 재실행 안전): 레거시 일기 복사, 기록·사진 소유자 백필(기기 소유자 우선), 반영 상태 이전. 로컬 DB 사본으로 검증(일기 131건 일치, 소유자 없는 기록 1,281건 → 0건, 재실행 시 변경 0건)
  - 운영 적용: 백업(`turso db shell <db> .dump > backup.sql`) 후 `TURSO_AUTH_TOKEN=... node scripts/migrate-journals-per-user.mjs --db libsql://... [--apply]`
- [x] PR 1 후속: `resolveLocationActor` 사용 핸들러의 도달 불가 `isAuthenticated: false` 분기 제거
- [x] PR 1 회귀 수정: Automate용 `sync/timeline-storage`(POST)·`sync/timeline-storage-presign`(GET)이 세션 미들웨어에 막히던 문제 → 공개 목록에 추가(핸들러가 세션/보안 토큰 검증), `resolveTimelineSyncActor`의 로컬 익명 모드 제거
- [~] PR 4: 서버 공통화
  - [x] `zod` 직접 의존성 추가, `server/utils/validation.ts`(`readBodyWith`) + `shared/schemas/{common,events,journal,photos}.ts`
  - [x] 적용: 이벤트 생성/수정/위치변경/일괄삭제, 일기 반영/취소, 일기 저장, 사진 수정 (`events.post`의 소스는 수동 입력 화면 선택지로 제한)
  - [x] 거리 계산 5곳 → `shared/utils/geo.ts`(`distanceMeters`, `distanceKm`)
  - [x] S3 presign: 이미 `s3Client.ts` 헬퍼 경유 중이라 변경 없음
  - [x] 스키마 추가 적용: 기기 등록, 조직 액션, 웹훅 토큰(지출·사진), WhatsApp·Telegram 연결, 장소 등록·공유·내보내기·가져오기, 카카오 키 테스트 (`shared/schemas/{devices,organization,settings}.ts`)
  - [ ] 남은 `readBody` 핸들러: 외부 웹훅 원문(`owntracks/push`, `sync/telegram`, `sync/expense-relay`, `sync/chrome`, `sync/timeline*`), 일괄 가져오기(`import-expenses`, `scan-*`, `photos/complete`·`presign`), `settings/index.post`(키-값 저장), 테스트용(`relay-test`, `expense-test`), `location-cache.put/delete`
  - [x] 오류 코드화 기반: `shared/utils/apiErrors.ts`(코드 목록) + `server/utils/apiError.ts` + 클라이언트 `app/utils/toErrorMessage.ts`(nuxtbase 대체, `apiErrors.<CODE>` 번역) + `plugins/api-errors.ts`. 인증·권한·입력검증·기기 오류부터 적용, 코드별 ko/en 키 존재를 테스트로 검사
  - [ ] 나머지 한글 `statusMessage`를 코드로 전환
  - [x] `import-places` 분리: `placeImportParser.ts`(순수 파서, 테스트) + `placeImport.ts`(지도 링크 조회) — 427줄 → 189줄
  - [x] `relay` 분리: GPS 정제·튐 제거·방문/이동 분할(`gpsSegments.ts`), 기기 매칭(`gpsDeviceMatch.ts`), 중계기 대상 결정(`relayTarget.ts`) — 690줄 → 558줄, 단위 테스트 추가
  - [x] `whatsapp` 분리: 메시지 종류별 저장을 `whatsappIngest.ts`로 — 405줄 → 126줄
  - [x] `scan-s3` 입력 스키마 적용 (본문 로직 분리는 보류)
- [x] 보안 수정: 요청 본문에 다른 중계기 주소를 넣으면 저장된 중계기 토큰이 그 주소로 전송되던 문제(`sync/relay`, `sync/relay-test`) → 저장된 토큰은 저장된 주소로만 전송
- [x] 데이터 수정: 웹훅 사진(`sync/photo`, `telegram`, `whatsapp`) 저장 시 소유자(`user_id`) 누락 → 저장
- [x] 보안 수정: 기기별 OwnTracks 수신 토큰
  - 문제: 공용 수신 토큰 하나를 모든 가족에게 QR로 나눠 줬고, 수신 시 휴대폰이 보낸 username/deviceId를 그대로 믿어 다른 사람 타임라인에 좌표를 넣을 수 있었음. 매칭 안 된 좌표는 동기화한 사람에게 붙었음
  - `user_devices.ingest_token`(기기 등록 시 발급, 예전 기기는 QR을 열 때 발급), `owntracks_points.user_id`·`user_device_id` 추가
  - `owntracks/push`: 기기 토큰이면 기기·소유자 확정 저장, 공용 토큰은 예전 기기 호환용으로 유지
  - `sync/relay`: 확정된 소유자 우선, 이름 매칭 실패 좌표는 제외(원본 보존, 기기 등록 후 전체 재동기화로 반영)
  - `sync/timeline-storage`: 기기 토큰이면 그 기기 소유자로 확정(`user` 파라미터 무시)
  - QR·.otrc·딥링크가 기기 토큰 URL 사용, 설정 패널에 "토큰 재발급"
  - 공용 토큰은 관리자만 조회 (`ADMIN_ONLY_READ_SETTING_KEYS`)
  - 남은 것: OCI 중계 서버 경로는 이름 매칭 유지(중계 서버 수정 필요), 모든 기기가 새 QR로 바뀌면 공용 토큰 끄기 옵션
- [x] 데이터 수정: 늦게 도착한 GPS 좌표가 `sync/relay`에서 빠지던 문제
  - 원인: 모든 기기가 '마지막 좌표의 측정 시각' 하나를 동기화 기준으로 같이 씀 → 직접 수신 좌표는 DB 도착 순서(`owntracks_last_point_id`), 중계기 좌표는 측정 시각(`relay_points_synced_at`)으로 분리
  - 새 좌표 직전의 방문부터 다시 계산해 저장된 기록의 시간·경로를 고치고, 없던 구간만 추가(`gpsReconcile.ts`). 기존 기록은 지우지 않음
  - 남은 것: 중계기 좌표는 늦게 도착하면 여전히 빠질 수 있음(중계 서버가 도착 순서를 알려 줘야 함)
- [x] 동기화 알림 웹훅 `POST /api/hooks/sync?token=` (사용자별 토큰 `user_sync_webhooks`, 설정 > 외부 데이터 연동)
  - 다른 앱이 호출하면 GPS·타임라인(최근 7일)·R2 사진 동기화를 실행. `source=gps|timeline|photos`로 한정, 동시 호출은 하나로 모음, GPS는 10분 간격
  - 바로 성공으로 응답하고 동기화는 뒤에서 실행(`runInBackground.ts`, Vercel `waitUntil`). 시험 알림(`test`·`ping`)은 동기화 없이 성공만 응답
  - 동기화 로직을 `gpsSync.ts`·`photoS3Scan.ts`·`timelineStorageSync.ts`로 분리해 버튼과 웹훅이 공용
- [x] 보안 수정: 기기 등록 시 다른 사용자의 `device_id`를 본인 기기로 등록해 기록·향후 위치를 가로챌 수 있던 문제 → 기기 ID 전역 유일, 등록 조직 소속 검증, 관리자의 대리 등록은 같은 조직 구성원만
  - 참고: Tracker ID(2자)는 조직 단위 유일이라 다른 가족과 겹칠 수 있고, `device_id`가 TID인 레거시 기록은 같은 TID 사용자에게 매칭될 수 있음 → 마이그레이션으로 기록 소유자(`user_id`)를 채우면 영향 없음
- [ ] 마이그레이션 운영 적용 후 호환 경로(레거시 journals 본문 폴백, `timeline_events.is_applied`) 제거
- [ ] PR 6: 설정 내비 `UNavigationMenu` 전환 완료(로그인 화면 확인 필요)
  - [x] `DevicesSection` 1,200줄 → 974줄: QR·토큰·연결 감지 로직을 `useDeviceSetup`으로
  - [x] `GeocodingSection` 1,598줄 → 약 1,500줄: 행 편집·그룹 펼침·선택을 `usePlaceTableRows`로
  - [ ] 템플릿 분해(장소 표 행·모바일 카드, 기기 수동 등록 폼), `LocationSyncSection`
- [x] PR 8 색상: 번호 단계 primary 클래스 305곳 → 72곳
  - 배경·테두리·아이콘은 `bg-primary/10`, `border-primary/30`, `text-primary` 등 시맨틱 토큰으로
  - 강조 글자는 `text-primary-strong`(라이트 700 / 다크 400, `main.css`) 하나로 통일 — 기존 600 단계(흰 배경 3.3:1)도 AA(5.0:1) 이상으로 올라감
  - 남긴 것: 사진 확대 화면의 고정 어두운 배경(`neutral-800/900`), 활동 카테고리별 색상(`useActivityTheme`, `nodeColor`)은 데이터 구분용이라 원시 팔레트 유지
- [x] 데이터 모델·UI 정합성
  - 활동·일기 API가 기록마다 `can_modify` 반환 → 가족 기록은 수정·삭제 버튼 대신 "가족 기록" 배지, 수정 모달 읽기 전용, 지도 드래그 비활성
  - 일괄 삭제: 본인 기록만 삭제하고 제외 건수 안내 (서버는 여전히 섞이면 전체 거부)
  - 일기 타임라인: 본인 수동 입력만 실제 삭제, 나머지는 "일기에서 빼기"(unapply)
  - unapply 가 방문 기록을 전역 숨김하지 않음 (가족 일기에 영향 없음), 메모·지출 등은 본인 것만 숨김
  - 일기 노출(`journalVisibility.ts`): 가족이 공유한 메모·지출은 내가 반영했을 때만, 소유자가 숨겨도 내가 반영한 항목은 유지
  - 기기 QR 버튼: 본인 기기 또는 같은 조직 관리자만
  - 캘린더 합계: 공유된 내용(본인 + 가족 공유) 합계 유지
- [x] PR 9 (일부, 브랜치 `refactor/followups`): `useOrganizationApi`(조직 관리 7곳), `useEventApi`(활동 화면 반영·취소·삭제 6곳 + 일기 타임라인)
- [x] 입력 검증 추가: 사진 등록 완료(`completePhotosSchema`), 장소 삭제(`deletePlacesSchema`), 결제 알림 테스트(`expenseTestSchema`), 위치 동기화·중계기 테스트(`relaySyncSchema`)
- [x] 공용 OwnTracks 토큰 끄기: `owntracks_shared_token_enabled`(관리자 설정, 기본 켜짐). 끄면 기기별 토큰만 수신
- [x] 활동 테마의 미사용 원시 팔레트 클래스(`badgeBg`/`badgeBorder`, `bg-indigo-600` 등) 제거 — 색은 HEX + style 바인딩만 사용
- [x] 메시지·카드내역·메모 → 방문 노드 연결: `timeline_events.node_event_id`·`node_link_source` 컬럼, `nodeLinkMatcher`(장소 이름 → 체류 시간대 ±30분), 수집 시 자동 연결, `POST /api/activities/link-nodes` 일괄 연결, `POST /api/events/:id/node-link` 수동 연결·해제(수동은 자동이 덮어쓰지 않음)
  - 장소 표시(`shared/utils/placeTag.ts`): 메시지 맨 앞 `[장소] 메모`, 또는 본문 어디든 `@장소`. `/`·`#`은 표시가 아님. Telegram·WhatsApp 수집 시 `metadata.placeHint`로 저장하고 매칭에서 가장 먼저 씀
  - 병합된 노드: `timelineRefiner`가 합친 원본 노드 ID를 `merged_node_ids`로 남기고, 연결이 합쳐진 노드를 가리키면 화면에 보이는 노드로 바꿔 표시(`buildNodeAliasMap`)
  - 일기: 연결된 기록은 장소 카드 안에 묶어 표시(`journal_node_id`), 본문 마크다운에서도 장소 줄 아래 들여쓰기(`nestLinkedEventLines`). 장소 줄이 빠지면 하위 줄은 내어쓰기
  - 수정 모달 "연결된 장소": `1번 · 02:11 우리집 (10분 체류)` 형식
- [x] 헤더 날짜 구간 선택(`UCalendar range`, 최대 31일, URL `?from=&date=`)
  - 구간은 조회·목록용, 날짜가 하나 필요한 곳(일기 등)은 구간의 마지막 날. 개별 기록 설정은 날짜 기준 그대로
  - 활동 API `from` + `date` → `BETWEEN`. 여러 날 지도 노드 겹침은 날짜별 출발·도착으로 구분되므로 따로 처리하지 않음
  - 활동 > 장소 지도 위 날짜 선택(`USelect`) 제거
- [x] 카드 표시 정리
  - 장소 카드 배지: `노드 #n ·` 제거, 출발·도착·체류시간만 (번호는 왼쪽 원)
  - 메시지 카드: Telegram·WhatsApp 배지와 사용자 이름 배지 제거(왼쪽 브랜드 로고로 구분), 제목·내용은 한 줄 말줄임 + 툴팁
  - 일기 카드: 사용자 이름 배지, `#n`, 장소 기록의 "장소" 분류 배지·상세 주소, 연결된 기록의 시각 제거. 연결된 기록은 제목 한 줄
  - Telegram·WhatsApp 아이콘은 `i-simple-icons-*` 브랜드 로고 (`app/utils/messageSourceIcons.ts`)
- [x] 일기 본문의 장소 줄에서 상세 주소 제거(`formatJournalEventLine`). 예전 줄의 주소는 일기 반영 시 `stripLocationAddresses`가 정리
- [x] 휴대폰 공유 목록으로 AI 대화·메모 저장
  - nuxtbase `v1.6.1`의 `site.manifest.shareTarget` 사용 (`app/app.config.ts`) → `/site.webmanifest`에 `share_target` (`/share?title=&text=&url=`, GET)
  - `/share` 페이지: 공유 내용 합치기, 링크로 Claude·ChatGPT·Gemini 판별(`shared/utils/sharedText.ts`), 클립보드 붙여넣기, 장소 칸 또는 `[장소]`·`@장소`로 방문 노드 연결, 읽은 뒤 주소창의 공유 내용 삭제
  - 저장: `source: 'manual'`, `category: ai-claude | ai-chatgpt | ai-gemini | memo`, `metadata.via = 'share'`. 메시지·일기에 서비스 로고 배지
  - 기록 설명 최대 길이 5,000 → 20,000자
- [x] 활동 화면 UI 일관성 (1단계: 공용 조각 · 화면별 정리)
  - 왼쪽 패널 공용 컴포넌트: `ActivityFilterList`(필터 목록, `items` 배열), `ActivitySidebarHeader`(아이콘·제목·건수·도움말)
  - 상태 배지 `GBadge` + `app/utils/badges.ts`: 장소·메시지·웹은 `journalReflectBadges`(일기 반영됨 / 미반영), 사진은 `placeLinkBadges`(장소 연결 / 미연결). 미반영·미연결은 회색
  - 사진: 헤더 날짜(구간, `?date=all`)를 따름, 큰 제목 헤더 제거 → 일괄 작업 바부터 시작, 본문 폭 `max-w-5xl`, 미리보기는 `PhotoLightboxModal`(`readonly` + `#actions` 슬롯)
  - 빈 상태는 `UEmpty`(nuxtbase에 G 컴포넌트 없음), 로딩은 `GLoading`
  - 왼쪽 요약: 필터와 겹치는 개수·헤더와 겹치는 조회 날짜 제거, 메시지는 총 지출만
- [x] 활동 화면 2·3단계: 공용 틀(`ActivityWorkspace`·`WorkspaceLeft`·`provide/inject` 컨텍스트) 제거, 페이지가 직접 조립
  - 컴포저블: `useActivityFeed`(조회·날짜·정렬·구성원), `useMessageSourceFilter`·`useBrowseDomainFilter`(`app/composables/useActivityFilters.ts`, 필터 항목 포함), `useTimelineRoute`(경로 배지·장시간 체류 기본 선택·지도 포커스), `useActivityActions`(선택·반영·삭제·수정·사진)
  - 컴포넌트: `ActivitySidebar`(왼쪽 패널 틀·헤더), `ActivityActionDialogs`(수정 모달·사진 뷰어·숨긴 파일 입력), `ActivityFilterList`, `ActivityBulkActionBar`
  - 페이지(`pages/activity/location|messages|browse|photos.vue`)가 `AppPanelTeleport` 내용과 본문을 직접 가짐. 타입은 `app/utils/activityTypes.ts`
  - 선택 정리: 필터 변경뿐 아니라 목록을 새로 받을 때도 화면에 없는 항목을 선택에서 뺌
- [x] 활동 > AI 사용 내역 (`/activity/ai`): 메시지 · 웹 기록 중 AI 대화(category `ai-*` 또는 본문에 Claude · ChatGPT · Gemini 주소)를 `type=ai` 로 따로 조회하고 메시지 · 웹 목록에서는 뺌 (`server/utils/aiEvents.ts` SQL 조건 ↔ `shared/utils/aiService.ts` 화면 판별, 같은 기준 유지). left = 반영 상태 · 서비스 · 가져온 곳 필터(`useAiFilter`), main = 목록, right(640px) = 질문 · 답변(`shared/utils/aiConversation.ts`, 답변은 MDC 마크다운). 공유 저장한 AI 대화는 저장 뒤 이 화면으로 이동
- [x] AI 대화 내보내기 가져오기 (활동 > AI 왼쪽 "내보내기 파일 가져오기"): Claude `conversations-000.zip`(메일 링크는 manifest json → 그 안의 주소로 받음) · ChatGPT 내보내기 zip 을 브라우저에서 풀어(`shared/utils/zipReader.ts`, DecompressionStream) 대화 × KST 날짜 기록으로 바꾸고(`shared/utils/aiExport.ts`, 본문은 `[Q]`/`[A]` 줄 표시) 900k 글자 · 200건 그룹으로 `POST /api/ai/import` 전송. `source='ai'`, id = md5(사용자 + 서비스 + 대화 + 날짜) → 다시 가져오면 제목 · 본문만 갱신. AI 기록은 일기에 본문 대신 `🤖 [제목](원본 주소)` 한 줄로 반영. Claude 답변은 마지막 도구 호출 뒤 글(최종 답)만, 그림 블록 자리 안내문("This block is not supported…")은 지움. 가져온 대화는 지난 날짜에 흩어지므로 AI 화면 왼쪽에 "기록 있는 날짜"(API `dateCounts`) 목록. Gemini(Google Takeout) 는 아직 없음
- [x] 개인 색 사용자마다 하나로 통합: `user.color`(추가 열, NULL 이면 최근 기기 색 → 기본 색, nuxtbase `resolvePersonalColor`). 서버가 기록 · 구성원 · 기기에 붙이는 색은 모두 사용자 색(`PERSONAL_COLOR_SQL`, `attachDeviceMetaToEvents`), 앱 전체 `settings` 의 `activity_color`/`device_color` 와 브라우저 localStorage 는 더 이상 쓰지 않음. 내 색은 세션(better-auth additionalFields `color`)으로 받고 layer 의 `PUT /api/nuxtbase/user/color` 로 저장. `user_devices.color` 열은 읽지 않지만 지우지 않음(나중에 직접 삭제). better-auth 는 스키마 검사 실패를 프로세스 동안 기억하므로 세션 조회 전 항상 `getDb()`(스키마 초기화) 먼저 (`server/plugins/auth.ts` 의 `ready`)
- [x] 기록 주인 배지 복구(`ActivityOwnerBadge`): 메시지 · 웹 · AI 목록과 AI 상세, 구성원 둘 이상일 때만. 데스크톱 = 이름, 모바일 = 첫 글자 `UAvatar`, 배경 = 주인의 개인 색
- [x] nuxtbase `v1.9.0` 적용 (2026-12-19): 앱의 인증 · 조직 · 화면 설정 중복 코드를 layer 것으로 교체 (자세한 구분은 `docs/nuxtbase-layer-plan.md` "적용 결과")
- [ ] 남음: 외부 웹훅(OwnTracks·Telegram·WhatsApp·Chrome·지출 중계)과 설정 저장 API 스키마, 한글 `statusMessage` → 오류 코드(약 120곳), `LocationSyncSection` 분해, `photos.vue` 분해, OCI 중계기 기기별 토큰, 사진 뷰어 어두운 배경 색

결정 사항 (2026-12-17): 비로그인 요청은 모든 환경에서 차단 · 입력 검증은 zod · journals 마이그레이션은 코드/로컬 테스트까지만, 운영 적용은 사용자가 백업 후 진행

### 개인 저장소 (브랜치 `feat_r2`, 2026-12-22)

- 시스템 공용 R2(환경변수 `S3_*`)를 쓰지 않음. 사용자마다 설정 > 개인 저장소에서 자기 R2 · S3 호환 저장소를 등록
  - 표 `user_storages` (비밀 키는 `BETTER_AUTH_SECRET` 에서 만든 키로 AES-256-GCM 암호화, `server/utils/secretBox.ts`). 서버 비밀을 바꾸면 비밀 키를 다시 입력해야 함
  - 표 `user_storage_files`: 이미 가져온 파일과 etag (바뀐 파일만 다시 읽음)
- 루트 폴더(`root_folder`, 기본 '' = 버킷 맨 위) 아래에 폴더 세 개. 실제 경로는 루트 + 폴더 (`joinStorageFolder`)
- 폴더 세 개 (기본값은 gsync 폴더와 같음: `timeline/`, `photos/`, `messages/`)
  - 타임라인: 폴더의 JSON 을 모두 읽음. 동기화 버튼 · 메뉴는 고른 기간을 다시 읽고(`all`), 웹훅은 바뀐 파일만
  - 사진: 폴더 스캔으로 방문 장소에 연결. 앱에서 올린 사진은 `{사진 폴더}{yyyy}/{MM}/{id}.{ext}`
  - 메모: gsync 메시지 형식(`{폴더}/yyyy/MM/dd/HHmmss-id.json`, `{폴더}/yyyy/MM/yyyy-MM-dd.jsonl`, `{폴더}/files/…`)을 출처 `memo` 로 가져옴. 본인만 보임, 첨부 사진은 `s3_ref`
- gsync 연결 코드로 등록 (`POST /api/user/storage/gsync`): GLog 서버가 `{gsync}/api/app-link` 에 코드와 내 동기화 웹훅 주소를 보내고, 받은 저장소 정보 · 읽기 전용 키 · 알림 서명 비밀 값 · 앱 토큰을 암호화해 저장. gsync 의 basePath 가 루트 폴더
  - 웹훅은 `X-Gsync-Signature` 가 오면 서명 확인(틀리면 401), gsync 알림의 `objects[].key` 로 동기화 대상 판단
  - 읽기 전용 키(`read_only`)면 앱에서 사진 올리기 409, 사진 삭제 시 저장소 파일은 남김. 연결 해제 시 gsync 쪽 연결도 끊음
- 사진 주소는 항상 `/api/photos/{id}` 이고, 올린 사람의 저장소 임시 주소로 넘겨 줌
- 동기화 웹훅에 `memos` 추가 (`?source=memos`, 또는 알림의 파일 경로로 판단)
- 제거: 메신저 API 설정(Telegram · WhatsApp), 카드 결제 · Pay 연동 전체(푸시 웹훅 · 중계 · 수동 입력 · 파일 가져오기), 사진 자동 백업 웹훅, 사진 로컬 폴더 스캔, 위치 동기화의 타임라인 JSON 가져오기(저장소 · 파일 업로드), 타임라인 presign
  - 예전에 로컬 폴더에서 연결한 사진은 계속 열림 (`photo_library_paths` 설정은 읽기만)
- 시스템 R2 의 기존 사진은 더 이상 열리지 않음 (개인 저장소로 옮기면 다시 연결 필요)

## 현재 상태와 남은 확인 사항 (2026-12-18)

- `main`과 `refactor/followups`가 같은 커밋(`b328e65`). 다음 작업은 `refactor/followups`에서 이어 가고, 요청 없이 새 브랜치를 만들지 않음
- 운영 DB: 새 컬럼 `node_event_id`·`node_link_source`는 스키마 초기화에서 자동 추가(추가만, 기존 데이터 변경 없음)
- 공유 목록: 배포 후 휴대폰에서 기존 GLog 앱을 설치 삭제하고 Chrome에서 "앱 설치"를 다시 해야 목록에 나옴 (manifest 캐시 1시간). **아직 실기기 확인 안 함.** 공유 페이지 저장도 실제로 눌러 확인하지 않음
- iPhone은 웹 앱 공유 대상 미지원 → 필요하면 단축어로 `/share?text=` 호출
- 과거 데이터
  - 장소 표시 기능 배포 전 운영 웹훅으로 받은 메시지(`@우리집 메모 테스트 3`, `/우리집 ...`)는 제목에 표시가 그대로 남아 있음
  - 이미 주소가 들어간 일기 본문(예: 12-18)은 그날 기록을 다시 "일기 반영"할 때 주소가 빠짐
  - 예전 기록 연결은 활동 화면 메뉴의 "메시지·카드 장소 자동 연결"로 날짜·구간 단위 실행
- 모바일 패널 폭: nuxtbase `mobileSize` 로 지정 (`pages/activity/location.vue` left · `ai.vue` right = `md`). 예전 임시 CSS(`data-mobile-panel`)는 삭제함
- 아이디어(미착수): PC Chrome 웹기록에서 `claude.ai/chat`·`chatgpt.com/c`·`gemini.google.com/app` 주소를 AI 대화로 분류, 휴대폰 AI 앱 사용 시간(MacroDroid 앱 열림·닫힘 → 전송), 공식 내보내기(`conversations.json`, Takeout) 가져오기

## 결정이 필요한 사항

1. 비로그인 로컬 모드(현재 `resolveLocationActor`의 관리자 폴백)를 유지할지, 유지한다면 어떤 환경에서만 허용할지.
2. 입력 검증 라이브러리: `zod`(생태계·Nuxt UI 폼 호환) vs `valibot`(번들 크기).
3. 운영 Turso DB 마이그레이션 시점과 백업 절차.

- 개인 저장소 화면을 GSync 연결 · 고급 설정 탭으로 나눔. gsync 주소는 관리자 설정(설정 > gsync 서버, 키 `gsync_url`, 없으면 환경변수 `GSYNC_URL`)으로 옮기고 사용자는 연결 코드만 넣음. 연결 후 연결 정보와 조회 결과(폴더별 파일 수 · 최근 파일 · 가져오기)를 보여 줌.
- 사진 연동은 저장소 방식으로 나눔: gsync 연결은 읽기 전용이라 조회만(앱 업로드 버튼 · 메뉴 숨김), 직접 등록은 조회 + 업로드. gsync 연결 중에는 동기화 웹훅 재발급 · 삭제 · 끄기를 서버에서 409 로 막음(gsync 알림 주소가 끊기지 않게).
- 설정 메뉴 그룹: 조직 및 계정 / 환경 설정 / 동기화 및 연동(개인 저장소 · 동기화 웹훅 · 외부 데이터 연동) / GPS 동기화(기기 등록 · 위치 동기화) / 지도 관리(시스템 장소 · 개인 장소) / 시스템(GPS 수신 · gsync 서버 · 데이터베이스). 동기화 웹훅은 외부 데이터 연동에서 별도 메뉴로 분리.
- 외부 데이터 연동 메뉴를 정리: 외부 지도 장소 가져오기는 지도 관리 아래 별도 메뉴, Chrome 방문 기록은 일단 숨김, 남은 사진 연동은 메뉴 이름을 사진 연동으로 바꾸고 개인 저장소를 등록했을 때만 보임 (예전 ?tab=integrations 는 사진 연동으로).
- 데이터 내보내기 API: 다른 앱(gsync 등)이 내 OwnTracks 위치를 받아 감. `GET /api/export/locations` (Bearer `glog_ex_` 키, 해시만 저장) + 조건 from · to | days · after(이어받기) · device · maxAccuracy · format(json · jsonl · geojson · csv) · limit · tz. 안내는 `GET /api/export`. 설정 > 동기화 및 연동 > 데이터 내보내기 API 에서 키 발급 · 조건별 주소 만들기 · 미리보기.
- 공용 OwnTracks 토큰 제거: 위치 수신(`/api/owntracks/push`)과 Automate 타임라인 동기화는 기기 토큰만 받음. 설정 키 `owntracks_ingest_token` · `owntracks_shared_token_enabled`, 환경변수 `OWNTRACKS_INGEST_TOKEN` 은 더 이상 쓰지 않음. 공용 토큰으로 들어온 `owntracks_points`(`user_id` 없음)는 삭제.
- AI 연결(MCP): `POST /api/mcp` (Streamable HTTP, 세션 없이 JSON 응답). 인증은 데이터 내보내기 API 키만 받음. 도구 7개 모두 읽기 전용, 키 주인 본인 기록만 (조직 구성원 기록 제외). 설정 > 데이터 내보내기 API 에 연결 안내.

## GSync 제거 · 일기 md 저장 · 편집기 교체 (2026-12-30)

- GSync 연결 방식 제거: 연결 코드 · 폴더 새로고침 · 관리자 주소 · `X-Gsync-Signature` 확인을 없애고 R2 · S3 직접 등록만 둠. `user_storages.gsync_*` 열은 남겨 두고 쓰지 않음(추가만 하는 스키마 규칙).
- 예전 GSync 가 준 키는 `read_only = 1` 로 남아 있어, 읽기 · 쓰기 키를 다시 넣을 때까지 저장소에 쓰지 못함(화면에 안내).
- 일기 저장 시 `{루트}journals/YYYY/MM/YYYY-MM-DD.md` 도 씀(`server/utils/journalStorage.ts`). 활동 반영 · 취소로 본문이 바뀔 때도 뒤에서 맞춤. DB 저장은 파일 쓰기 실패와 상관없이 성공.
- 초안은 `{초안 폴더}YYYY/MM/YYYY-MM-DD.md` 를 먼저 읽고 없으면 폴더 바로 아래를 읽음.
- 편집기는 Nuxt UI `UEditor`(저장 형식은 마크다운 그대로). 변환은 `shared/utils/editorMarkdown.ts`.

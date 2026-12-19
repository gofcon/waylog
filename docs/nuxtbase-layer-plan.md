# nuxtbase layer 이전 계획

Waylog 에 있는 공통 기능을 `github:gofcon/nuxtbase`(로컬 `D:\Nuxt\layer\nuxtbase`)로 옮기는 계획.
작업은 nuxtbase 에서 하고, 버전마다 Waylog 의 `extends` 를 올려 바꿔 끼운다.

- 현재 (2026-12-19): Waylog `extends: ['github:gofcon/nuxtbase#v1.9.0']`. 1~3단계는 nuxtbase 가 `v1.9.0` 하나로 냈고 Waylog 적용 완료, 남은 것은 4단계
- 원칙: **일반 기능은 layer, Waylog 데이터 모델에 묶인 것은 앱**. layer 화면은 slot 으로 앱 정보를 끼울 자리를 둔다
- layer 규칙: i18n 키는 `nuxtbase.*`, 설정은 `app.config.ts`, 공통 컴포넌트는 `G*` / `GBlock*`, README 에 사용법 기록

---

## 적용 결과 (v1.9.0, 2026-12-19)

| 기능 | layer 것을 씀 | Waylog 에 남긴 것 |
|---|---|---|
| 로그인 서버 | `serverAuth`, `getAuthSession`, `requireAuthSession`, `/api/auth/**` | `server/plugins/auth.ts`: DB 연결(kysely), `admin_yn`, secret · 주소, `ready: getDb` |
| API 보호 | `auth.protectApi` + 서버 미들웨어 | 공개 웹훅 목록 `shared/utils/publicApiRoutes.ts` |
| 로그인 화면 · 사용자 메뉴 | `/login`, `AppUserMenu`(조직 전환 포함), `useAuth()` | 없음 |
| 조직 · 멤버 | `GBlockOrganization`, `useOrganization`, 개인 조직 자동 생성 | 기기 수(`#stats`, `#member-extra`), 조직이 바뀌면 화면 데이터 다시 읽기(`AppOverlays.vue`), 공유 규칙 `dataScope*` |
| 화면 설정 · 개인 색 | `GBlockAppearance`, `useUserColor`, `resolvePersonalColor`, `PUT /api/nuxtbase/user/color` | 지도 미리보기(`#preview`), 예전 기기 색 대체(`useActivityTheme`), `PERSONAL_COLOR_SQL` |
| 모바일 패널 폭 | `mobileSize` | 없음 (임시 CSS 삭제) |

주의할 점
- **`useDB()` 덮어쓰기**: layer 서버 코드(개인 색 저장 · 개인 조직)가 앱 DB 를 쓰도록 `server/lib/useDB.ts` 를 `nuxt.config` 의 `nitro.imports`(priority)로 지정. `server/utils` 에 같은 이름으로 두면 dev 와 build 에서 다른 쪽이 선택됨
- 날짜 형식: layer 는 drizzle 로 정수(ms), better-auth(kysely)는 ISO 문자열로 저장 → layer 가 만든 개인 조직 · 멤버의 `createdAt`, 색 저장 때의 `user.updatedAt` 은 정수. 둘 다 읽는 데 문제없음. SQL 로 날짜를 비교할 일이 생기면 주의
- 받은 초대는 이메일 인증을 한 계정(Google 포함)에만 보임. 이메일 · 비밀번호 가입자를 초대하려면 인증 메일 발송 설정 필요

layer 에서 고치면 좋은 것 (다음 버전)
- `useDB` 를 앱이 정식으로 바꿀 수 있는 옵션 (예: `defineNuxtbaseAuth({ client })`) → 위 덮어쓰기 삭제
- `AppUserMenu` 앱 메뉴 항목을 `app.config` / 메뉴 데이터로 받기 (지금은 `AppHeader` 가 props 없이 그려서 앱이 항목을 넣을 수 없음 → 예전 "조직 관리 · 기기 관리" 바로가기 · 받은 초대 개수 배지가 빠짐)
- `useUserColor` 의 예전 색 대체 값(fallback) 옵션 → `useActivityTheme` 의 내부 상태 키 사용 삭제

---

## 0. 먼저 정할 것 (작업 전)

### 0-1. 인증 DB 열 이름이 다름 ⚠️
| | nuxtbase | Waylog |
|---|---|---|
| 연결 | drizzle (`server/database/schema.ts`) | kysely `LibsqlDialect` (better-auth 기본) |
| 열 이름 | **snake_case** (`email_verified`, `created_at`, `user_id`) | **camelCase** (`emailVerified`, `createdAt`, `userId`) |
| 스키마 생성 | `pnpm db:push` (drizzle-kit) | 앱 `initializeSchema()` 가 CREATE/ALTER |

같은 테이블 이름에 열 이름이 달라 그대로 합칠 수 없다.

**결정: layer 를 better-auth 기본 이름(camelCase)으로 맞춘다** (2026-12-19)
- better-auth 의 기본 열 이름이 camelCase(`emailVerified`, `userId`, `activeOrganizationId`)이고, 공식 문서 · CLI(`npx @better-auth/cli generate`) · 플러그인(organization 등)이 모두 이 이름을 기준으로 함. snake_case 는 `fields` 매핑을 열마다 따로 적어야 하고 플러그인을 켤 때마다 늘어남
- nuxtbase 를 쓰는 다른 앱이 없어 layer 쪽 변경 영향이 없고, Waylog 운영 DB(Turso)는 이미 camelCase 라 데이터 변경 없음
- 할 일: `server/database/schema.ts` 의 열 이름만 camelCase 로 (`integer('emailVerified', …)` 등, TS 속성 이름은 그대로). layer 로컬 `.data/auth.db` 는 지우고 `db:push` 다시
- 규칙: **better-auth 가 만드는 테이블 = camelCase, 앱 테이블 = snake_case**
  - better-auth 테이블: `user`, `session`, `account`, `verification` + organization 플러그인 `organization`, `member`(`organizationId`, `userId`), `invitation`(`organizationId`, `inviterId`), `session.activeOrganizationId`
  - 앱 테이블(`events`, `user_devices`, `journals` 등)은 `user_id`, `organization_id` 그대로. 서로 잇는 SQL 은 `JOIN member m ON m.userId = e.user_id` 처럼 섞어 씀 (지금도 이렇게 동작)
  - `user` 에 앱이 더하는 열: 새 열은 camelCase 로 (`color` 처럼 한 단어면 상관없음). 기존 `admin_yn` 은 그대로 두되 layer 로 옮길 일이 생기면 그때 이름 정리

### 0-2. 다른 앱 영향
현재 nuxtbase 를 쓰는 앱은 Waylog 하나 (2026-12-19 확인). 새 앱이 생기기 전에 2단계(인증 통합)까지 끝내는 것이 좋음.

### 0-3. 개발 방식
layer 변경을 바로 확인하려면 Waylog `nuxt.config.ts` 를 잠시 로컬 경로로:
```ts
extends: ['../../Nuxt/layer/nuxtbase'] // 확인 끝나면 github:gofcon/nuxtbase#vX.Y.Z 로 되돌림
```
(로컬 경로 extends 는 커밋하지 않음)

---

## 1단계 — v1.7.0: 화면 설정 · 개인 색 · 모바일 패널 폭 (작음, 안전) ✅ v1.9.0 에 포함

인증 구조를 거의 건드리지 않는 것부터.

### nuxtbase 작업
1. **모바일 패널 폭 옵션** `panels.left/right.mobileSize`: `'xs' | 'sm' | 'md' | 'lg' | 'full'` (기본 `'xs'` = 지금 `max-w-xs`)
   - `layouts/default.vue` 의 `USlideover :ui="{ content: 'max-w-xs' }"` 를 옵션 값으로
2. **화면 설정 블록** `GBlockAppearance` (가칭)
   - 라이트 · 다크 · 시스템 (`useColorMode`), 언어 (`useUiLocale` / `setLocale`), 개인 색 선택
   - slot: `preview` (앱이 개인 색 미리보기를 끼움), `extra` (앱 전용 행 추가)
   - 데이터 배열 기반 `URadioGroup` (지금 Waylog `ColorSwatchPicker` 를 `GColorSwatchPicker` 로 이전)
3. **개인 색 (사용자마다 하나)**
   - `app.config.ts`: `personalColor: { enabled, default: '#4f46e5', presets: [{ id, color }] }`
   - 서버: better-auth `user.additionalFields.color` (input: false) + drizzle `user.color` 열, `PUT /api/nuxtbase/user/color` (zod HEX 검증)
   - 클라이언트: `useUserColor()` → `{ color, presetId, presets, setColor }` (세션의 `user.color`, 없으면 기본 색, 저장 후 세션 다시 읽기)
   - 공용 함수: `resolvePersonalColor()`, `isHexColor()` (Waylog `shared/utils/personalColor.ts` 이전)
4. i18n `nuxtbase.appearance.*`, README "화면 설정 · 개인 색" 절
5. 태그 `v1.7.0`

### Waylog 바꿔 끼우기
- `nuxt.config.ts` extends → `#v1.7.0`
- `location.vue` 등 `definePageMeta({ panels: { left: { mobileSize: 'md' } } })` → `main.css` 임시 규칙, `ActivitySidebar` `mobileWide`, `AiDetail` `data-mobile-panel` 삭제 (`docs/refactoring-plan.md` "임시 CSS")
- `AppearanceSection.vue` → `GBlockAppearance` + `#preview` slot 에 지도 노드 미리보기만 남김
- `useActivityTheme()` → `useUserColor()` 를 감싸는 얇은 래퍼 (기기 색 대체 `setLegacyColor` 는 앱에 남김), `ColorSwatchPicker.vue` · `PUT /api/user/color` 삭제
- 인증이 아직 앱 것이므로 **Waylog `server/utils/auth.ts` 의 `color` 필드는 유지** (layer 엔드포인트 대신 앱 엔드포인트를 쓰거나, 2단계까지 앱 엔드포인트 유지)

### 확인
- 라이트/다크 · 언어 · 개인 색 저장 → 새로고침 후 유지, 다른 브라우저에서도 같은 색
- 모바일 375px: 장소 왼쪽 패널 폭, AI 오른쪽 패널 폭

---

## 2단계 — v1.8.0: 인증 통합 (큼, 로그인에 직접 영향) ✅ v1.9.0 에 포함

Waylog 가 layer 인증을 통째로 덮어쓰는 구조를 없앤다. 3단계(조직)의 전제.

### 지금 차이
| | nuxtbase | Waylog |
|---|---|---|
| 서버 | `serverAuth()`, `getAuthSession()`, `requireUser()` | `auth`(lazy), `getOptionalSession()`, `requireAuthSession()` (event.context 캐시, 401 코드 `UNAUTHORIZED`) |
| 로그인 방식 | Google | Google + **이메일 · 비밀번호** |
| 플러그인 | 없음 | `organization({ organizationLimit: 3 })` |
| 훅 | 없음 | 가입 후 개인 조직 생성, 세션 생성 시 활성 조직 지정 |
| 추가 필드 | 없음 | `admin_yn`, `color` |
| 클라이언트 | `useAuth()` (`useState('auth-session')`, 서버에서 처음 읽음) | `app/utils/auth-client.ts` (`better-auth/vue` `useSession` + `organizationClient`) — **두 개가 같이 돎** |
| API 보호 | 페이지 미들웨어 `auth.global.ts` | 서버 미들웨어 `server/middleware/auth.ts` (모든 `/api/**`, 공개 목록 `apiAccess.ts`) |
| 로그인 화면 | `pages/login.vue` | `AppLoginForm.vue` (339줄), `AppUserMenu.vue` (215줄) 덮어씀 |

### nuxtbase 작업
1. **인증 옵션 주입**: 앱이 better-auth 옵션을 더할 수 있게
   - 서버 util `defineNuxtbaseAuth()` 또는 Nitro 훅 `nuxtbase:auth-options` 로 `plugins`, `user.additionalFields`, `databaseHooks`, `database`(0-1 A안), `trustedOrigins` 를 합침
   - `app.config.ts`: `auth.providers: ['google', 'email']` (이메일 · 비밀번호 켜기)
2. **스키마 검사 순서** 보장: better-auth 는 스키마 검사 실패를 **프로세스가 끝날 때까지 기억**함 → 세션 조회 · `/api/auth/**` 전에 항상 앱 스키마 준비 훅을 먼저 기다리게 (`nuxtbase:db-ready` 같은 훅, Waylog 에선 `getDb()`)
3. **클라이언트 하나로**: `useAuth()` 가 better-auth client 를 노출 (`useAuth().client`), 플러그인(organizationClient 등)은 옵션으로. 세션 상태도 하나 (`useState('auth-session')`)
4. **서버 API 보호(선택 켜기)**: `server/middleware` 로 `/api/**` 로그인 필수 + 공개 경로 목록 (`app.config` 또는 `defineNuxtbasePublicRoutes()`), 401 은 오류 코드 형식(아래 4단계와 맞춤)
5. **로그인 화면**: 이메일 · 비밀번호 폼 포함, 문구 i18n, 로그인 후 이동은 기존 `safeRedirect`
6. 태그 `v1.8.0`

### Waylog 바꿔 끼우기
- `server/utils/auth.ts` → 옵션 주입 파일로 축소 (organization 플러그인 · 개인 조직 훅 · `admin_yn`/`color` · libsql 연결)
- `security.ts` 의 `getOptionalSession`/`requireAuthSession` → layer 것 사용 (이름 다르면 래퍼), `server/middleware/auth.ts` · `apiAccess.ts` → layer 공개 경로 목록으로
- `app/utils/auth-client.ts` 삭제 → `useAuth()` 로 (`settings.vue`, `AppUserMenu.vue`, `AppLoginForm.vue`, `useActivityTheme.ts`)
- `AppLoginForm.vue` · `AppUserMenu.vue` → layer 것으로 (앱 전용 메뉴 항목은 slot / 메뉴 데이터)

### 확인 (로그인 · 데이터 모두)
- Google / 이메일 로그인 · 로그아웃 · 새로고침 유지, 비로그인 `/api/**` 401, 웹훅(OwnTracks · 지출 · Telegram · WhatsApp)은 세션 없이 통과
- 새 사용자 가입 → 개인 조직 자동 생성 · 활성 조직 지정
- 새 열 추가 직후 서버 기동에서도 로그인 정상 (스키마 검사 순서)

---

## 3단계 — v1.9.0: 조직 · 멤버 관리 ✅ v1.9.0 에 포함

### 나누기
| layer (일반) | Waylog (앱 전용) |
|---|---|
| 조직 만들기 · 전환 · 개수 제한 | 조직별 기기 수 · 통계 (slot) |
| 초대 보내기 · 받은 초대 수락 / 거절 / 취소 | 기록 공유 규칙 (방문 공유, 메모 · 지출 비공개 등 — `dataScope*.ts`) |
| 멤버 목록 · 역할 · 내보내기 | 조직 범위 데이터 조회 (`resolveDataScope`) |
| 가입 시 개인 조직 자동 생성 (켜고 끄기) | |

### nuxtbase 작업
1. `app.config.ts`: `auth.organization: { enabled, limit, autoPersonalOrg }` → 켜면 better-auth `organization` 플러그인 + 클라이언트 `organizationClient`
2. 스키마: `organization`, `member`, `invitation` 테이블 + `session.activeOrganizationId` (0-1 결정에 맞춰)
3. `useOrganization()`: 활성 조직, 내 조직 목록, 멤버, 받은 초대, 동작(create / setActive / invite / accept / reject / cancel / removeMember)
   - Waylog 의 `/api/organization/actions.post.ts` 대부분은 better-auth 조직 엔드포인트(`/api/auth/organization/*`)를 클라이언트에서 바로 부르면 됨 → layer 서버 코드 최소화
4. 화면 `GBlockOrganization` (가칭): 받은 초대 · 활성 조직 카드 · 조직 목록 · 멤버 · 초대
   - slot: `stats` (활성 조직 카드 통계), `member-extra` (멤버 행 오른쪽)
5. 개인 조직 자동 생성 (`ensureUserDefaultOrganization` 이전, 이름 · slug 규칙은 옵션)
6. i18n `nuxtbase.organization.*`, 태그 `v1.9.0`

### Waylog 바꿔 끼우기
- `OrganizationSection.vue`(534줄) → `GBlockOrganization` + `#stats` 에 기기 수
- `useOrganizationApi.ts`, `/api/organization/actions.post.ts`, `details.get.ts` → 앱 통계가 필요한 부분만 남기고 삭제
- `server/utils/organization.ts` → layer 것 사용
- 활동 화면의 구성원 목록(`familyMembers`, 사용자 배지 표시 조건)은 그대로 (앱 데이터)

### 확인
- 조직 만들기 · 전환 → 활동 · 일기 데이터 범위가 바뀜
- 초대 → 다른 계정 수락 → 구성원 2명 → 활동 목록 사용자 배지 표시
- 멤버 내보내기 → 그 사람 기록이 조직 범위에서 빠짐

---

## 4단계 — v1.10.0 이후: 추가로 옮길 공통 기능

Waylog 코드를 훑어 일반 기능으로 보이는 것. 위 단계와 독립이라 순서는 필요에 따라.

| 우선 | 기능 | Waylog 위치 | layer 형태 | 비고 |
|---|---|---|---|---|
| 높음 | **API 오류 코드 체계** | `shared/utils/apiErrors.ts`, `server/utils/apiError.ts`, `app/plugins/api-errors.ts`, `app/utils/toErrorMessage.ts` | 서버 `apiError(status, code, msg)`, 클라이언트 `toErrorMessage` 가 `data.code` 를 i18n 으로 번역. 코드 목록은 앱이 확장 | layer 에 이미 `toErrorMessage` 가 있음 → **앱이 덮어쓰는 중**, 합쳐야 함 |
| 높음 | **zod 요청 검증** | `server/utils/validation.ts` (`readBodyWith`) | `readBodyWith(event, schema)` → 400 + `INVALID_INPUT` + issues | 오류 코드 체계와 같이 |
| 높음 | **API 로그인 필수 + 공개 경로 목록** | `server/middleware/auth.ts`, `server/utils/apiAccess.ts` | 2단계에 포함 | |
| 중간 | **zip 만들기 · 읽기** | `server/utils/zipBuilder.ts`, `shared/utils/zipReader.ts` | `shared/utils` 로 (의존성 없음, 브라우저 · 서버 모두) | 테스트 같이 이전 |
| 중간 | **S3 / R2 presigned 업로드** | `server/utils/s3Client.ts` (445줄) | 서버 util + 업로드 composable (Vercel 4.5MB 제한 회피) | 설정 키 이름 정리 필요 |
| 중간 | **마크다운 편집기 · 내보내기** | `MarkdownEditor.vue`(484줄), `useMarkdownExport.ts` | `GMarkdownEditor` | 일기 전용 기능(이벤트 블록 등)이 섞였는지 확인 후 |
| 중간 | **사진 보기 모달** | `PhotoLightboxModal.vue`(288줄) | `GImageLightbox` (넘기기 · 확대 · `actions` slot) | 캡션 · 공유 스위치 · 삭제는 앱 쪽 slot 으로 |
| 낮음 | 사용자 배지 | `activity/OwnerBadge.vue` | `GUserBadge` (이름 / 모바일 첫 글자, 개인 색) | 1단계 개인 색 뒤에 |
| 낮음 | 휴대폰 공유 받기 | `pages/share.vue` 의 받는 부분 | `useShareTarget()` (title · text · url 정리) | manifest `shareTarget` 은 이미 layer |
| 낮음 | KST 날짜 함수 | `shared/utils/date.ts` | `useFormat()` 와 겹치는지 보고 시간대 옵션으로 | |

앱에 남길 것 (layer 로 안 감): 활동 · 일기 · 지도 · 노드 · 기기 · OwnTracks · WhatsApp · Telegram · 지출 · AI 내보내기 가져오기, `dataScope*`, `journal*`, 개인 색의 지도 노드 명도 규칙(`nodeColor.ts`).

---

## 단계별 공통 체크리스트

nuxtbase
- [ ] 기능 + i18n(ko · en, `nuxtbase.*`) + README 절
- [ ] `pnpm lint` · 타입 확인, 다른 앱 영향 확인 (0-2)
- [ ] 태그 `vX.Y.Z` 푸시

Waylog
- [ ] 로컬 경로 extends 로 먼저 확인 → `github:gofcon/nuxtbase#vX.Y.Z` 로 바꿈
- [ ] 앱 쪽 중복 코드 삭제, `npm test` · lint · 브라우저 확인 (데스크톱 + 모바일 375px)
- [ ] `docs/refactoring-plan.md` 진행 기록, 운영 DB 변경이 있으면 백업 후 수동 적용 안내

---
description: GLog UI 레이아웃·반응형·컴포넌트·i18n 원칙 및 프로젝트 개발 가이드라인
---

# GLog (Waylog) 프로젝트 작업 규칙

## 1. UI 레이아웃 및 공통 컴포넌트 원칙 (Nuxt UI 시맨틱 컴포넌트 · `nuxtbase` `G*` 우선)
- 불필요한 중첩 `div`와 과도한 카드형 UI(카드 안에 또 카드를 넣거나 모든 영역을 `rounded-2xl border shadow` 박스로 감싸는 패턴)를 지양한다.
- **Nuxt UI 시맨틱 컴포넌트 · HTML5 시맨틱 태그 우선**: 범용 `div`·`button`·`span`을 수동으로 감싸기보다 역할에 맞는 Nuxt UI v4 컴포넌트와 HTML5 시맨틱 태그를 우선 사용한다.
  - 영역 컨테이너·구분: 최상위 섹션은 `<UContainer as="section">` + `<header>` + `<USeparator>`, 독립 강조·미리보기 블록은 `<UCard>` (카드 안에 카드 중첩 지양), 개별 항목·목록은 `<article>` · `<UPageCard>` · `<UPageList>` · `<UPageGrid>` · `<nav>`
  - 버튼·이미지·아바타: 원시 `<button>` 대신 `<UButton>`, 프로필 아바타는 `<UAvatar>`, 일반/사진 이미지는 `<NuxtImg>`(인증 API·`blob:` URL은 `provider="none"`)를 사용한다.
  - 폼·입력·선택: `<UFormField>`, `<UInput>`, `<UTextarea>`, `<USwitch>`, 단일 선택 옵션은 데이터 배열 기반 `<URadioGroup>`
  - 탐색·접기·피드백: `<UTabs>`, `<UAccordion>`, `<UAlert>`, `<UBadge>`, `<UProgress>`, `<UTooltip>`
  - 반복되는 동일 형식 UI(색상 스와치, 테마/언어 옵션 등)는 하드코딩 나열 대신 데이터 배열(`items`) 또는 공용 컴포넌트로 분리한다.
- 가능하면 `flex`와 `grid` 중심의 플랫한 구조를 사용하고, 고정 화면 레이아웃(`data-app-fixed`) 내부에서 이중 스크롤바나 요소 잘림이 생기지 않도록 `h-full flex flex-col`, `flex-1 min-h-0`, `auto-rows-fr` 패턴을 사용하며 가변 텍스트/배지 셀에는 `min-w-0 min-h-0 overflow-hidden`을 적용한다.
- **페이지 일관성 (`AppPanelTeleport` 배치)**: `definePageMeta({ panels })`와 `<AppPanelTeleport to="left|right">`는 항상 `app/pages/` 페이지 컴포넌트에 직접 배치하고, 하위 컴포넌트 내부에 숨기지 않는다.
- **`nuxtbase` `G*` · `GBlock*` 공통 컴포넌트 · 컴포저블 우선** (`v1.5.1+` 계층):
  - 단독(`g/G*.vue`): 아이콘 + 라벨 `<GIconText>`, 도움말 아이콘 `<GHint>`, 값 기반 배지 `<GBadge>`(`app/utils/badges.ts` + `defineBadgeMap()`), 로딩 `<GLoading>`(`block` | `inline` | `overlay`), i18n 날짜·시각 `<GTime>` 및 `useFormat()`.
  - 조합(`g/block/*.vue`, `GBlock*`): 아이콘+글자+도움말 `<GBlockHintText>`, 섹션 `<GBlockSection>`(`variant="card" | "plain"`, `divided`, `:ui="{ title, icon, description, actions, ... }"`), 섹션 헤더 `<GBlockSectionHeader>`, 설정 행 `<GBlockSettingRow>`, 확인 모달 `<GBlockConfirm>`(`useConfirm()`). 보조 설명은 `tooltip` prop / `hint` prop 사용 (핵심 경고·필수 안내는 `description`이나 `<UAlert>` 유지).
  - 알림·오류: `useConfirm()`, `useNotify()`(`success`/`info`/`warning`/`error`/`fromError`), `toErrorMessage()`를 사용한다.

## 2. 다국어(i18n) 원칙
- 화면에 표시되는 모든 UI 라벨·제목·설명·버튼·상태·안내 문구는 하드코딩하지 않고 `@nuxtjs/i18n` 키(`$t(...)` / `t(...)`)를 사용한다.
- 새 키는 반드시 `i18n/locales/ko.json`과 `i18n/locales/en.json` 양쪽에 함께 등록한다.
- 키 네이밍은 기능/화면 단위의 **계층적 dot-notation 구조**로 작성한다 (예: `settings.appearance.title`, `settings.relay.urlLabel`, `activity.location.empty`, `diary.editor.saved`, `calendar.header.monthTitle`).

## 3. 반응형 브레이크포인트 원칙 (2단계 기본)
- 중간 브레이크포인트(`sm:`, `md:`)를 불필요하게 나누지 않고, **모바일(기본, 접두사 없음, `< 1024px`) 1개 + 데스크톱(`lg:`, `≥ 1024px`) 1개** 2단계를 기본 기준으로 적용한다.
- 이는 `nuxtbase` 레이어의 `isDesktop` 전환 기준(`1024px`)과 일치시킨다.
- 모바일(`< lg`)에서는 좌/우 패널 컨트롤 버튼과 햄버거 메뉴 버튼을 `AppFooter`(`gof-header` 배경)에 배치하고, 헤더는 핵심 요소만 간결하게 유지한다.

## 4. 색상 및 테마 원칙
- `github:gofcon/nuxtbase` 레이어 기준 팔레트(`gof` `#505f6d`, `primary` green, `warning` amber, `error` rose, `neutral` zinc)를 유지하고, 라이트/다크 모드 모두에서 명도·채도 대비(WCAG AA 이상)를 확보한다.
- 원시 팔레트 클래스(`zinc-*`, `amber-*`, `rose-*` 등)를 직접 쓰지 않고 Nuxt UI 시맨틱 토큰(`bg-default`, `bg-muted`, `border-default`, `border-muted`, `text-highlighted`, `text-default`, `text-toned`, `text-muted`, `text-dimmed`, `primary`/`secondary`/`success`/`info`/`warning`/`error`/`gof`)을 사용한다.

## 5. Turso / Vercel 운영 제약
- **Turso(libSQL)**: `LEFT JOIN ... ON (SELECT ...)` 형태의 상관 서브쿼리를 사용하지 않고, 별도 조회 후 메모리 매칭(예: `attachDeviceMetaToEvents`)을 사용한다.
- **Vercel Serverless**: 4.5MB 요청 본문 제한 및 함수 타임아웃을 고려해, 대용량 파일(사진·Google Timeline JSON 등)은 S3/R2 Pre-signed 직접 업로드 또는 클라이언트 사전 파싱 + 청크 분할 전송 + `db.batch()` 방식을 사용한다.
- **Nuxt `useFetch`**: 페이지 초기 진입·전환을 막는 직렬 `await useFetch` 대신 `useLazyFetch`를 기본으로 사용하고, `query`에는 일반 함수가 아닌 `Ref`/`ComputedRef`를 전달한다.

## 6. Git 작업 규칙
- 사용자가 커밋, 머지, 푸시 등 Git 관련 명령(예: "커밋", "머지", "푸시", "커밋 푸시", "머지 푸시")을 지시하면 추가 확인이나 허락을 구하지 않고 즉시 실행한다.
- 단, 사용자가 명시적으로 요청하지 않은 상태에서 임의로 커밋·머지·푸시하지 않는다.

## 7. 응답 언어
- 사용자에게 보내는 모든 답변(진행 상황 안내, 작업 요약, 질문, 확인 요청 포함)은 한국어로 작성한다.
- 코드 식별자·명령어·파일 경로·로그 원문은 그대로 두고, 설명 문장만 한국어로 쓴다.
- 커밋 메시지는 기존 저장소 관례(영문 Conventional Commits)를 따른다.

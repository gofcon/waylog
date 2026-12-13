---
description: Waylog UI 레이아웃·반응형 원칙 및 프로젝트 개발 가이드라인
---

# Waylog 프로젝트 작업 규칙

## 1. UI 레이아웃 원칙 (`flex` / `grid` 우선)
- 불필요한 중첩 `div`와 과도한 카드형 UI(카드 안에 또 카드를 넣거나 모든 영역을 `rounded-2xl border shadow` 박스로 감싸는 패턴)를 지양한다.
- 가능하면 `flex`와 `grid` 중심의 플랫한 구조를 사용하고, 영역 구분은 `gap-*`, `border-b`, `divide-x`, `divide-y` 등으로 간결하게 처리한다.
- 고정 화면 레이아웃(`data-app-fixed`) 내부에서 이중 스크롤바나 요소 잘림이 생기지 않도록 `h-full flex flex-col`, `flex-1 min-h-0`, `auto-rows-fr` 패턴을 사용하고, 가변 텍스트/배지가 들어가는 그리드 셀에는 `min-w-0 min-h-0 overflow-hidden`을 적용한다.
- **페이지 일관성 (`AppPanelTeleport` 배치)**: `definePageMeta({ panels })`와 `<AppPanelTeleport to="left|right">`는 항상 `app/pages/` 페이지 컴포넌트에 직접 배치하고, 하위 컴포넌트 내부에 숨기지 않는다.

## 2. 반응형 브레이크포인트 원칙 (2단계 기본)
- 중간 브레이크포인트(`sm:`, `md:`)를 불필요하게 나누지 않고, **모바일(기본, 접두사 없음, `< 1024px`) 1개 + 데스크톱(`lg:`, `≥ 1024px`) 1개** 2단계를 기본 기준으로 적용한다.
- 이는 `nuxtbase` 레이어의 `isDesktop` 전환 기준(`1024px`)과 일치시킨다.
- 모바일(`< lg`)에서는 좌/우 패널 컨트롤 버튼과 햄버거 메뉴 버튼을 `AppFooter`(`gof-header` 배경)에 배치하고, 헤더는 핵심 요소만 간결하게 유지한다.

## 3. 색상 및 테마 원칙
- `github:gofcon/nuxtbase` 레이어 기준 팔레트(`gof` `#505f6d`, `primary` green, `neutral` zinc)를 유지하고, 라이트/다크 모드 모두에서 명도·채도 대비(WCAG AA 이상)를 확보한다.

## 4. Turso / Vercel 운영 제약
- **Turso(libSQL)**: `LEFT JOIN ... ON (SELECT ...)` 형태의 상관 서브쿼리를 사용하지 않고, 별도 조회 후 메모리 매칭(예: `attachDeviceMetaToEvents`)을 사용한다.
- **Vercel Serverless**: 4.5MB 요청 본문 제한 및 함수 타임아웃을 고려해, 대용량 파일(사진·Google Timeline JSON 등)은 S3/R2 Pre-signed 직접 업로드 또는 클라이언트 사전 파싱 + 청크 분할 전송 + `db.batch()` 방식을 사용한다.
- **Nuxt `useFetch`**: 페이지 초기 진입·전환을 막는 직렬 `await useFetch` 대신 `useLazyFetch`를 기본으로 사용하고, `query`에는 일반 함수가 아닌 `Ref`/`ComputedRef`를 전달한다.

# 🧭 Waylog — Local-First Lifelog & Markdown Journal (Nuxt 4 + Nuxt UI + SQLite)

로컬 우선(Local-First) 개인화 라이프로그 및 마크다운 일기 애플리케이션입니다.  
방문 장소, 카드 결제(식사/지출), 웹 브라우징 기록을 시간대별 타임라인으로 모으고, 이를 참고하여 마크다운으로 하루의 일기를 작성 및 보관합니다.

---

## ✨ 주요 기능

1. **시간대별 수직 타임라인 (Hourly Timeline)**:
   - 방문 장소(위치), 카드 결제(식사/쇼핑), 웹 브라우징(Chrome), 미디어 활동을 시간순으로 일목요연하게 표시.
   - 타임라인 이벤트 수동 추가, 수정 및 삭제.

2. **분할 뷰(Split View) 마크다운 일기 에디터**:
   - 좌측 작성창, 우측 실시간 마크다운 렌더링 미리보기.
   - **✨ 활동 요약 자동 삽입**: 버튼 클릭 한 번으로 오늘의 장소 목록과 지출 내역 표를 마크다운 본문에 즉시 삽입.
   - 날씨, 기분(Mood), 태그 입력 및 2초 디바운스 자동 저장·날짜 이동 자동 플러시·브라우저 이탈 방지(`Ctrl+S` 즉시 저장 지원).

3. **인터랙티브 동선 지도 (Leaflet & OpenStreetMap)**:
   - 타임라인에 등록된 위경도 좌표를 마커 핀으로 띄우고, 이동 순서대로 경로선(Polyline)을 자동 연결하여 하루의 동선 시각화.

4. **소비 및 활동 요약 대시보드**:
   - 오늘의 총 지출액, 항목별 결제 내역, 크롬 방문 주요 사이트 자동 요약.

5. **다양한 데이터 소스 연동 (Settings)**:
   - **Google Maps Timeline JSON**: 스마트폰에서 내보낸 타임라인 JSON을 업로드하여 $10^7$ 좌표 변환 후 장소/경로 자동 적재.
   - **Chrome 방문 기록**: 로컬 PC의 `History` SQLite 파일을 안전하게 복사하여 당일 방문 URL/제목을 타임라인으로 가져오기.
   - **카드 결제 웹훅 (Webhook)**: 스마트폰(Tasker 등)에서 결제 문자가 올 때 실시간으로 로컬 서버로 HTTP POST 전송.

6. **로컬 우선(Local-First) & 100% 프라이버시**:
   - 데이터는 오직 로컬 PC의 `data/lifelog.db` (SQLite WAL 모드)에만 저장되며 외부 서버로 일체 전송되지 않습니다.
   - **Obsidian 호환 ZIP 내보내기**: 버튼 클릭 한 번으로 모든 일기를 YAML Frontmatter(위치, 지출, 타임라인)가 포함된 단일 `.zip` 아카이브로 다운로드 가능.

---

## 🛠️ 기술 스택

- **Framework**: [Nuxt 4](https://nuxt.com/) (Vue 3, Vite, Nitro)
- **UI & Icons**: [Nuxt UI 4](https://ui.nuxt.com/) + Tailwind CSS v4 + Lucide Icons
- **Database**: 로컬 SQLite ([better-sqlite3](https://github.com/WiseLibs/better-sqlite3))
- **Markdown**: [markdown-it](https://github.com/markdown-it/markdown-it)
- **Map**: [Leaflet](https://leafletjs.com/)
- **Date Utility**: [dayjs](https://day.js.org/)

---

## 🚀 실행 방법

### 1. 개발 서버 실행
```bash
# 의존성 설치 (최초 1회)
pnpm install

# 로컬 개발 서버 시작
pnpm dev
```
브라우저에서 `http://localhost:3000`으로 접속합니다.

### 2. 프로덕션 빌드 및 검증
```bash
# 핵심 로직 단위 테스트
pnpm test

# 프로덕션 빌드 및 실행
pnpm build
node .output/server/index.mjs
```

---

## 📂 프로젝트 구조

```
waylog/
├── app/
│   ├── app.vue                 # 앱 루트 (UApp 래퍼)
│   ├── layouts/
│   │   └── default.vue         # 상단 헤더, 네비게이션, MD 내보내기, 다크모드
│   ├── pages/
│   │   ├── index.vue           # 메인 대시보드 (캘린더 + 타임라인 + 에디터 + 지도)
│   │   └── settings.vue        # 데이터 소스(크롬, 타임라인, 웹훅, DB) 설정
│   ├── components/
│   │   ├── CalendarNav.vue     # 날짜 이동 및 오늘 통계 요약 배지
│   │   ├── TimelineView.vue    # 시간대별 수직 타임라인 & 크롬 빠른 동기화
│   │   ├── MarkdownEditor.vue  # 분할 뷰 마크다운 에디터 & 활동 요약 삽입
│   │   ├── MapPreview.vue      # Leaflet 지도 동선 & 마커 시각화
│   │   ├── ContextSummary.vue  # 지출 요약 & 웹 탐색 기록 패널
│   │   └── AddEventModal.vue   # 타임라인 이벤트 수동 추가 모달
│   └── assets/css/main.css     # 스크롤바 및 커스텀 스타일
├── server/
│   ├── utils/db.ts             # 로컬 SQLite 초기화 및 테이블 스키마 정의
│   └── api/
│       ├── journal/[date].ts   # 일기 및 타임라인 조회/저장 API
│       ├── events/             # 이벤트 추가/삭제 API
│       ├── calendar/summary.ts # 월별 요약 통계 API
│       ├── sync/chrome.ts      # Chrome History SQLite 읽기 API
│       ├── sync/timeline.ts    # Google Timeline JSON 파서 API
│       ├── sync/expense.ts     # 카드 결제 웹훅 API
│       ├── settings/           # 설정 조회/저장 API
│       └── export/markdown.ts  # Obsidian 호환 .md 일괄 내보내기 API
├── data/
│   └── lifelog.db              # SQLite 로컬 데이터베이스 파일 (자동 생성)
├── nuxt.config.ts
└── package.json
```

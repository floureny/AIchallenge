# 서로서로 — 지역 공유자원 통합 AI 검색 (시제품)

공유누리 공공개방자원을 수집해 지도·목록으로 보여 주고, 자연어 질문으로 찾는 웹 시제품입니다.
나중에 관리자 페이지에서 등록할 민간 자원도 같은 화면에 함께 표출되도록 설계했습니다.

## 실행

```bash
npm install
npm run dev        # http://localhost:3000
npm run sync       # 공유누리 → Supabase 전체 동기화 (약 5.6만 건, 수 분)
npm run sync -- parking   # 특정 분류만 (meeting, lecture, sports, parking, culture, goods, education)
npm run sync:seoul # 서울시 공공서비스예약 → Supabase (약 3천 건, 접수 상태 포함, 서울시가 내린 서비스는 삭제)
```

환경변수는 `.env.local`에 있습니다(깃에 올라가지 않음).

```bash
npm run check-apis          # 공유누리 API별 승인 상태 확인 (⛔ 권한 없음 → ✅ 정상이 되면 승인된 것)
npm run sync -- classes     # 자원분류목록 → resource_classes (승인 전에는 안내 후 건너뜀)
```

지도는 react-leaflet 대신 Leaflet을 직접 쓴다 (`ResourceMap.tsx`). Next.js 16 `cacheComponents`는 페이지를 떠날 때
화면을 숨긴 채 effect만 정리·재실행하므로, 지도를 매번 새 컨테이너에 만들고 크기가 0일 때는 화면 맞추기를 미룬다.

## 화면

| 주소 | 화면 | 파일 |
|---|---|---|
| `/` | 홈(대시보드): 검색, 나눔터·모음터 진입, 현황, 분류별 자원, 수요 신호, 최근 등록 | `src/components/Dashboard.tsx` |
| `/ask` | AI 검색: 자연어 질문 → 자연어 답변 + 예약 바로가기 카드 (`?q=` 지원, 홈 검색창이 여기로 옴) | `src/components/AiSearch.tsx` |
| `/share` | 나눔터: 공유자원 카드형 목록 (`?q=`, `?category=` 지원) | `src/components/Explorer.tsx` (`view="list"`) |
| `/share/map` | 나눔터 > 지도로 보기: 목록 + 지도 | `src/components/Explorer.tsx` (`view="map"`) |
| `/gather` | 모음터: 관리주체 등록 신청, 접수번호로 진행 조회 | `src/components/Gather.tsx` |

모음터 신청은 `public.submissions`에 쌓인다. 브라우저 → `/api/gather`(보안문자 확인) → DB 함수 `submit_resource`
(서버 전용 `SUBMIT_TOKEN` 필요, 같은 IP 하루 10건 제한, IP는 HMAC 값만 저장) 순서로만 들어간다.
보안문자는 외부 키 없이 동작하는 자체 이미지 캡차(`src/lib/captcha.ts`)이며, 운영 시 Cloudflare Turnstile 등으로 교체 권장.

환경변수(`.env.local`, 서버 전용): `SUBMIT_TOKEN`(= `private.app_settings`의 `submit_token`), `CAPTCHA_SECRET`.

디자인: KRDS(범정부 UI/UX 디자인 시스템) 색상 토큰과 Pretendard GOV 글꼴 (`src/app/globals.css`).
없는 주소와 준비 중인 화면은 `ComingSoon` 컴포넌트로 '미완성' 안내를 보여 준다 (`not-found.tsx`, `error.tsx`, `/admin`).
상태: `submitted`(신청) → `reviewing`(검토) → `approved`(승인) → `published`(등록·표출) / `rejected`(반려).
관리자 화면에서 승인하면 `resources`에 `source='private'`로 옮기고 `submissions.resource_id`를 연결한다.

## 구조

| 경로 | 역할 |
|---|---|
| `scripts/sync-eshare.mjs` | 공유누리 OpenAPI(POST+JSON) 수집 → `sync_eshare_batch` RPC로 저장 |
| `scripts/sync-seoul.mjs` | 서울 열린데이터광장 `tvYeyakCOllect` 수집 → `upsert_resources` RPC로 저장, `finish_sync`로 마무리 (`SEOUL_OPENAPI_KEY` 필요) |
| `supabase/migrations/0001_init.sql` | DB 스키마 (적용 완료) |
| `src/lib/query-parser.ts` | 자연어 질문 → 검색 조건. **LLM으로 바꿀 때 이 파일만 교체** |
| `src/lib/resources.ts` | Supabase 조회, 검색 기록 |
| `src/components/Explorer.tsx` | 검색창·필터·목록·지도 화면 |
| `src/components/ResourceMap.tsx` | Leaflet 지도 (OpenStreetMap, 키 불필요) |
| `src/components/ResourceCard.tsx` | 자원 카드·상세 |

## AI 검색 (`/ask`)

질문 → `/api/ask` → Claude(claude-haiku-5-5)가 도구를 불러 **내부 정보만으로** 찾고 → 답변 글과 추천 카드를 한 줄씩(NDJSON) 흘려보낸다. 웹 검색은 쓰지 않는다.

| 도구 | 하는 일 |
|---|---|
| `search_resources` | 내부 DB 검색. 지역 우선 규칙 내장: 시군구 → 같은 시도 → 전국 / 지역이 없으면 내 위치 반경 3→10→30→80km → 전국. 5건이 모일 때까지 넓히고 결과마다 찾은 범위(scope)를 붙인다 |
| `get_resource_details` | 공유누리 `rsrc/detail`을 **지금** 조회: 신청 가능 여부(`usePsblYn`), 무료 여부, 운영기관, 소개글(운영시간·요금·신청 기간). 서울시 공공예약 자원은 동기화된 접수 상태·접수 기간·이용 기간 |
| `show_recommendations` | 고른 1~5곳을 예약 버튼이 있는 카드로 화면에 보낸다 |

- 파일: `src/app/api/ask/route.ts`(대화 반복), `src/lib/ai-search/tools.ts`(도구), `prompt.ts`(시스템 프롬프트·오늘 달력), `types.ts`(주고받는 자료)
- **실시간 예약 현황(날짜·시간대별 빈자리)은 받지 않는다.** 공유누리 OpenAPI에 그런 API가 없다. 그래서 AI는 남은 시간을 단정하지 않고,
  소개글의 운영시간·신청 기간으로 "○월 ○일부터 신청 가능"을 계산해 알려 주며, 남은 자리는 예약 페이지에서 확인하도록 안내한다.
  나중에 예약 현황 API를 얻으면 `tools.ts`에 `check_availability` 도구를 하나 더하면 된다.
- 환경변수: `ANTHROPIC_API_KEY` (서버 전용, `.env.local`과 Vercel 둘 다). 없으면 `/api/ask`가 503으로 안내한다.
- 같은 접속자 10분에 20번 제한(서버 인스턴스별), 질문 300자 제한. 질문은 `search_logs`에 `[AI]`를 붙여 남긴다.

## 공공데이터 파일 등록

```bash
npm run import -- "C:\Users\...\폴더" --dry-run   # 변환·중복 검사 결과만 확인
npm run import -- "C:\Users\...\폴더"             # 등록 (source='opendata')
```

- 파일별 변환기는 `scripts/import-opendata.mjs`의 `ADAPTERS`에 있다. 새 형식의 파일은 변환기를 추가해야 한다.
- 좌표가 없으면: 공유누리 같은 도로명주소 → 같은 기관 시설 → OSM 지오코딩 → OSM 도로 기준(대략, 설명란에 표시) 순서로 보완
- 반경 150m 안의 공유누리 주차장이 같은 도로명주소이거나 기관명이 같으면 중복으로 보고 제외
- 개방 약정이 끝난 자원은 `status='pending'`(화면 비노출)으로 등록

## 내 주변 검색

접속하면 브라우저 위치 권한(GPS)을 요청하고, 허용하면 가까운 자원을 반경 2→5→10→30km로 넓혀 가며 찾습니다.
거부하면 `/api/ip-location`(Vercel 위치 헤더 또는 ipapi.co)으로 대략 위치를 씁니다. 위치는 저장하지 않습니다.
DB 함수: `nearby_resources(lat, lng, 반경km, 분류, 출처, 검색어, 개수)` (`0002_nearby.sql`)

## 데이터 모델 (`public.resources`)

- `source`: `public.sources`의 코드 — `seoul`(서울시 공공서비스예약) / `eshare`(공유누리) / `opendata`(공공데이터) / `private`(민간)
- **원본 1건 = 카드 1장.** 출처가 달라도, 같은 이름·주소여도 묶지 않고 그대로 보여 준다. 중복은 `duplicate_candidates` 보기로 확인한 뒤 관리한다
  (`same_booking`: 공유누리 예약 링크가 서울시 예약과 같음, `same_name_address`: 같은 출처 안에서 이름·주소가 같음)
- 예약 정보(서울시 등): `apply_status`(접수중·예약마감·접수종료·안내중·예약일시중지), `bookable`, `apply_start_at`~`apply_end_at`, `use_start_date`~`use_end_date`, `class_name`, `is_free`
- `resource_slots`: 날짜·시간대별 빈자리 (예약 현황 API가 열리면 채운다), `sync_runs`: 동기화 기록 (`0008_booking_sources.sql`)
- `status`: `pending` / `approved` / `rejected` — **국민 화면에는 `approved`만 보임** (RLS)
- 공유누리에 없는 표준 양식 항목: `provider`(관리주체), `fee`, `open_hours`, `target`, `apply_method`, `contact`, `description`
  → 카드에 값이 있으면 자동으로 표시됩니다.

공유누리 분류 코드 매핑: 010100 회의실, 010200 강의실·강당, 010500 체육시설, 010700 주차장,
010000 나머지 → 문화·숙박, 020000 물품, 040000 교육·강좌. (030000 연구·실험장비는 제외)

`public.search_logs`: 질문·분류·시도·결과 수 (개인정보 없음) — 수요 분석용.

## 관리자 페이지를 만들 때

1. Supabase Auth로 관리자 로그인 추가
2. `submissions`·`resources`에 관리자용 RLS 정책 추가 (예: 관리자 테이블에 있는 사용자만 select/update)
3. 신청 검토 화면: `submissions.status`를 바꾸고 `review_note`(검토 의견·반려 사유) 기록
4. 승인된 신청을 `resources`(`source='private'`, `status='approved'`)로 옮기고 `resource_id` 연결 → `published`
5. 지도에 표시하려면 `lat`, `lng`를 채워야 함 (주소 → 좌표 변환 필요)
6. 엑셀 가져오기·내보내기: `scripts/import-opendata.mjs`의 변환·중복 검사 로직을 재사용

국민 화면 코드는 바꿀 필요 없이 승인된 민간 자원이 바로 함께 표출됩니다(민간 자원이 목록 위쪽에 정렬).

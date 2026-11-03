-- 육아용품 모음터: 기부 → 반입 → 검수·소독 → 물품 편입 → 나눔터 표출 → 대여·반납 (기획안 Ⅴ~Ⅷ)
-- 지자체가 수기로 관리하던 '대여 물품 현황'을 시스템화한다. 재고 관리가 아니라 보유 물품이 지금 빌릴 수 있는지를 관리한다.
--  - 보유하지 않은 품목은 나눔터·AI 검색에 나오지 않는다 (거점 × 품목 카드가 없다)
--  - 보유했지만 모두 대여·소독 중이면 '재고 없음(0)'으로 보인다
-- 시연용: 거점은 가칭, 인물은 가명, 본인인증은 '시연용 가상 인증'이다.

-- ---------- 1) 기준 정보 ----------

create table public.baby_depots (
  id text primary key,                 -- 'GU'
  name text not null,                  -- 서로 장난감도서관 구의점(가칭)
  org text not null,                   -- 관리(위탁)기관
  owner text not null,                 -- 소유기관 (지자체)
  sido text not null,
  sigungu text not null,
  address text not null,
  lat double precision,
  lng double precision,
  open_hours text,
  contact text,
  sort integer not null default 0
);

create table public.baby_item_types (
  code text primary key,               -- 'STR'
  name text not null,                  -- 유모차
  icon text,
  rental_days integer not null default 60,
  extend_days integer not null default 30,
  per_person integer not null default 1,
  fee text not null default '연회비 1만 원 (기초수급·한부모 면제, 다자녀 50% 감면)',
  needs_check boolean not null default false,  -- 카시트처럼 담당자 확인이 꼭 필요한 품목
  accept_note text,                    -- 접수 기준 안내
  sort integer not null default 0
);

-- 리콜 조회 (시연용 모의 데이터)
create table public.baby_recalls (
  id bigint generated always as identity primary key,
  item_type text not null references public.baby_item_types (code),
  model_pattern text not null,         -- 모델명에 이 글자가 들어가면 해당
  title text not null,
  recall_date date not null,
  action text not null
);

alter table public.baby_depots enable row level security;
alter table public.baby_item_types enable row level security;
alter table public.baby_recalls enable row level security;
create policy "거점은 누구나 조회" on public.baby_depots for select to anon, authenticated using (true);
create policy "품목은 누구나 조회" on public.baby_item_types for select to anon, authenticated using (true);
create policy "리콜 모의 데이터는 누구나 조회" on public.baby_recalls for select to anon, authenticated using (true);

-- ---------- 2) 개인정보: 따로 둔다 (기부·대여는 person_id로만 참조, 검색 기록과는 연결하지 않음) ----------

create table private.persons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  address text,                        -- 방문 수거·배송일 때만
  verified_via text not null default '시연용 가상 인증',
  consents jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table private.person_access_logs (  -- 개인정보 열람 기록
  id bigint generated always as identity primary key,
  person_id uuid not null,
  viewer text not null,
  purpose text not null,
  created_at timestamptz not null default now()
);

-- ---------- 3) 물품 (실물 1개 = 1줄) ----------

create table public.baby_assets (
  id uuid primary key default gen_random_uuid(),
  asset_no text not null unique,       -- GU-STR-001
  item_type text not null references public.baby_item_types (code),
  model text,
  made_year integer,
  depot_id text not null references public.baby_depots (id),
  owner text not null,                 -- 소유: 지자체
  manager text not null,               -- 관리: 위탁기관
  status text not null default 'available'
    check (status in ('inspecting', 'sanitizing', 'available', 'reserved', 'rented', 'retired')),
  rental_count integer not null default 0,
  donation_id uuid,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index baby_assets_depot_type_idx on public.baby_assets (depot_id, item_type, status);

alter table public.baby_assets enable row level security;
create policy "물품 현황은 누구나 조회" on public.baby_assets for select to anon, authenticated using (true);

-- ---------- 4) 기부 · 검수 ----------

create table public.baby_donations (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  receipt_no text not null unique default ('D' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))),
  person_id uuid not null,
  item_type text not null references public.baby_item_types (code),
  model text,
  made_year integer,
  condition text not null check (condition in ('상', '중', '하')),
  description text,
  photos text[] not null default '{}',
  delivery text not null check (delivery in ('dropoff', 'pickup')),  -- 거점 반입 / 방문 수거
  depot_id text not null references public.baby_depots (id),
  pickup_time text,
  status text not null default 'submitted'
    check (status in ('submitted', 'received', 'inspecting', 'awaiting_approval', 'passed', 'rejected', 'expired')),
  expires_at timestamptz not null default now() + interval '14 days',  -- 반입 기한
  reject_kind text check (reject_kind in ('safety', 'other')),
  reject_reason text,
  asset_id uuid references public.baby_assets (id),
  ip_hash text,
  captcha_jti text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index baby_donations_status_idx on public.baby_donations (status, created_at);
alter table public.baby_donations enable row level security; -- 함수로만

create table public.baby_inspections (
  id uuid primary key default gen_random_uuid(),
  donation_id uuid not null references public.baby_donations (id) on delete cascade,
  worker text not null,
  checklist jsonb not null default '{}',
  recall jsonb,                        -- 리콜 조회 결과
  result text not null check (result in ('pass', 'fail')),
  fail_kind text check (fail_kind in ('safety', 'other')),
  note text,
  sanitized boolean not null default false,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.baby_inspections enable row level security;

-- ---------- 5) 대여 ----------

create table public.baby_rentals (
  id uuid primary key default gen_random_uuid(),
  rental_no text not null unique default ('R' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))),
  person_id uuid not null,
  asset_id uuid not null references public.baby_assets (id),
  status text not null default 'reserved' check (status in ('reserved', 'rented', 'returned', 'canceled')),
  start_date date not null,
  due_date date not null,
  picked_up_at timestamptz,
  returned_at timestamptz,
  extended boolean not null default false,
  damaged boolean not null default false,
  note text,
  ip_hash text,
  captcha_jti text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index baby_rentals_asset_idx on public.baby_rentals (asset_id, status);
alter table public.baby_rentals enable row level security;

-- ---------- 6) 알림 · 작업 기록 · 수요 기록 ----------

create table public.baby_notices (           -- 화면 안 알림 카드 (문자·알림톡은 목업)
  id bigint generated always as identity primary key,
  person_id uuid not null,
  donation_id uuid references public.baby_donations (id) on delete cascade,
  rental_id uuid references public.baby_rentals (id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now()
);
alter table public.baby_notices enable row level security;

create table public.work_logs (              -- 공공일자리 실적 집계용
  id bigint generated always as identity primary key,
  worker text not null,
  task text not null check (task in ('receive', 'inspect', 'sanitize', 'return_check', 'handover')),
  target text,                         -- 접수번호·물품번호
  created_at timestamptz not null default now()
);
create index work_logs_created_idx on public.work_logs (created_at);
alter table public.work_logs enable row level security;

create table public.baby_demand_logs (       -- 찾았지만 없었던 수요 (개인정보와 절대 연결하지 않음)
  id bigint generated always as identity primary key,
  question text,
  item_type text,                      -- 품목 코드 (없는 품목이면 null, item_word에 원래 말)
  item_word text,
  area text,
  matched boolean not null,            -- 보유 거점이 있었는지
  available integer,                   -- 그때 대여 가능 수
  created_at timestamptz not null default now()
);
create index baby_demand_created_idx on public.baby_demand_logs (created_at);
alter table public.baby_demand_logs enable row level security;
create policy "수요 기록은 누구나 추가" on public.baby_demand_logs for insert to anon, authenticated
  with check (char_length(coalesce(question, '')) <= 300 and char_length(coalesce(item_word, '')) <= 50);

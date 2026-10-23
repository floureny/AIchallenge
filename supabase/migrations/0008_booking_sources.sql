-- 여러 출처(공유누리·서울시 공공서비스예약·공공데이터·민간)를 resources 한 표에 받는다.
-- 원본 1건 = 카드 1장. 중복도 묶지 않고 그대로 보여 주고, duplicate_candidates 보기로 확인한 뒤 관리한다.
-- 추가: 출처 목록(sources), 예약 정보 칸, 빈자리 표(resource_slots, 향후), 동기화 기록(sync_runs)
-- SQL Editor에서 여러 번 실행해도 되도록 만들었다 (앞서 시도한 카드 묶음 구조가 남아 있으면 지운다).

-- ---------- 0) 앞서 시도한 카드 묶음 구조 정리 ----------

drop function if exists public.upsert_services(text, text, jsonb, boolean);
drop function if exists public.finish_sync(text, text, timestamptz, integer);
drop function if exists public.nearby_facilities(double precision, double precision, double precision, text, text, text, integer);
drop function if exists public.facility_stats();
drop function if exists private.refresh_facilities(text[]);
drop table if exists public.service_slots;
drop table if exists public.services;
drop table if exists public.facilities;

-- ---------- 1) 출처 목록 ----------

create table if not exists public.sources (
  code text primary key,
  name text not null,
  provider text,                        -- 제공기관
  homepage text,
  license text,
  priority integer not null,            -- 목록 정렬 등에 쓰는 순서 (작을수록 먼저)
  last_synced_at timestamptz
);

insert into public.sources (code, name, provider, homepage, license, priority) values
  ('seoul', '서울시 공공서비스예약', '서울특별시', 'https://yeyak.seoul.go.kr', '공공누리 1유형', 1),
  ('eshare', '공유누리', '행정안전부', 'https://www.eshare.go.kr', null, 2),
  ('opendata', '공공데이터', '공공데이터포털 등', 'https://www.data.go.kr', null, 3),
  ('private', '민간', '모음터 등록', null, null, 4)
on conflict (code) do nothing;

alter table public.sources enable row level security;
drop policy if exists "출처는 누구나 조회" on public.sources;
create policy "출처는 누구나 조회" on public.sources for select to anon, authenticated using (true);

-- ---------- 2) resources: 출처는 sources를 따르고, 예약 정보 칸 추가 ----------

alter table public.resources drop constraint if exists resources_source_check;
alter table public.resources drop constraint if exists resources_source_fkey;
alter table public.resources add constraint resources_source_fkey
  foreign key (source) references public.sources (code);

alter table public.resources
  add column if not exists class_name text,            -- 세부 분류 (예: 체육시설 > 테니스장)
  add column if not exists is_free boolean,            -- 무료 여부 (모르면 null)
  add column if not exists apply_status text,          -- 접수 상태 (서울: 접수중·예약마감·접수종료·안내중·예약일시중지)
  add column if not exists bookable boolean,           -- 지금 신청 가능 (모르면 null)
  add column if not exists apply_start_at timestamptz, -- 접수 기간
  add column if not exists apply_end_at timestamptz,
  add column if not exists use_start_date date,        -- 이용(운영) 기간
  add column if not exists use_end_date date,
  add column if not exists ref_external_id text;       -- 다른 출처의 같은 예약 (공유누리 예약 링크 속 서울 SVCID)

-- 공유누리 자원 중 서울시 예약 페이지로 연결되는 것 (중복 후보 확인용)
update public.resources
set ref_external_id = substring(booking_url from 'rsv_svc_id=([A-Za-z0-9]+)')
where source = 'eshare' and booking_url like '%rsv_svc_id=%'
  and ref_external_id is distinct from substring(booking_url from 'rsv_svc_id=([A-Za-z0-9]+)');

create index if not exists resources_ref_idx on public.resources (ref_external_id) where ref_external_id is not null;
create index if not exists resources_source_synced_idx on public.resources (source, synced_at);
create index if not exists resources_apply_status_idx on public.resources (apply_status) where apply_status is not null;

-- ---------- 3) 날짜·시간대별 빈자리 (예약 현황 API가 열리면 채운다) ----------

create table if not exists public.resource_slots (
  resource_id uuid not null references public.resources (id) on delete cascade,
  slot_date date not null,
  start_time time not null,
  end_time time,
  status text not null check (status in ('available', 'booked', 'closed')),
  remaining integer,
  synced_at timestamptz not null default now(),
  primary key (resource_id, slot_date, start_time)
);

alter table public.resource_slots enable row level security;
drop policy if exists "예약 현황은 누구나 조회" on public.resource_slots;
create policy "예약 현황은 누구나 조회" on public.resource_slots for select to anon, authenticated using (true);

-- ---------- 4) 동기화 기록 ----------

create table if not exists public.sync_runs (
  id bigint generated always as identity primary key,
  source text not null references public.sources (code),
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  upserted integer,
  removed integer
);

alter table public.sync_runs enable row level security; -- 정책 없음: 함수로만 쓴다

-- ---------- 5) 동기화 함수 (스크립트가 SYNC_TOKEN으로 호출) ----------

create or replace function private.check_sync_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'sync_token') then
    raise exception 'invalid sync token';
  end if;
end;
$$;

-- 공유누리: 기존 함수에 서울 예약 연결(ref_external_id)만 더한다
create or replace function public.sync_eshare_batch(p_token text, p_rows jsonb, p_overwrite boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform private.check_sync_token(p_token);

  with rows as (
    select * from jsonb_to_recordset(p_rows) as r(
      external_id text, category text, name text, zip text, address text, address_detail text,
      sido text, sigungu text, lat double precision, lng double precision,
      booking_url text, image_url text, raw jsonb)
  ),
  upserted as (
    insert into public.resources as t
      (source, external_id, category, name, zip, address, address_detail, sido, sigungu,
       lat, lng, booking_url, image_url, ref_external_id, raw, synced_at, updated_at)
    select 'eshare', external_id, category, name, zip, address, address_detail, sido, sigungu,
           lat, lng, booking_url, image_url, substring(booking_url from 'rsv_svc_id=([A-Za-z0-9]+)'),
           raw, now(), now()
    from rows
    on conflict (source, external_id) do update set
      category = case when p_overwrite then excluded.category else t.category end,
      name = excluded.name, zip = excluded.zip, address = excluded.address,
      address_detail = excluded.address_detail, sido = excluded.sido, sigungu = excluded.sigungu,
      lat = excluded.lat, lng = excluded.lng, booking_url = excluded.booking_url,
      image_url = excluded.image_url, ref_external_id = excluded.ref_external_id,
      raw = excluded.raw, synced_at = now(), updated_at = now()
    returning 1
  )
  select count(*) into n from upserted;
  return n;
end;
$$;

-- 예약 정보가 있는 출처(서울시 공공서비스예약, 이후 지자체 API) 일괄 저장
create or replace function public.upsert_resources(p_token text, p_source text, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform private.check_sync_token(p_token);
  if p_source in ('eshare', 'private') then
    raise exception '% 출처는 이 함수로 저장하지 않습니다', p_source;
  end if;

  with rows as (
    select * from jsonb_to_recordset(p_rows) as r(
      external_id text, category text, class_name text, name text, address text, address_detail text,
      sido text, sigungu text, lat double precision, lng double precision,
      booking_url text, image_url text, provider text, fee text, is_free boolean, open_hours text,
      target text, apply_method text, contact text, description text, capacity integer,
      apply_status text, bookable boolean, apply_start_at timestamptz, apply_end_at timestamptz,
      use_start_date date, use_end_date date, data_source text, data_date date, raw jsonb)
  ),
  upserted as (
    insert into public.resources as t
      (source, external_id, category, class_name, name, address, address_detail, sido, sigungu, lat, lng,
       booking_url, image_url, provider, fee, is_free, open_hours, target, apply_method, contact, description,
       capacity, apply_status, bookable, apply_start_at, apply_end_at, use_start_date, use_end_date,
       data_source, data_date, raw, synced_at, updated_at)
    select p_source, external_id, category, class_name, name, address, address_detail, sido, sigungu, lat, lng,
           booking_url, image_url, provider, fee, is_free, open_hours, target, apply_method, contact, description,
           capacity, apply_status, bookable, apply_start_at, apply_end_at, use_start_date, use_end_date,
           data_source, data_date, raw, now(), now()
    from rows
    on conflict (source, external_id) do update set
      category = excluded.category, class_name = excluded.class_name, name = excluded.name,
      address = excluded.address, address_detail = excluded.address_detail, sido = excluded.sido,
      sigungu = excluded.sigungu, lat = excluded.lat, lng = excluded.lng, booking_url = excluded.booking_url,
      image_url = excluded.image_url, provider = excluded.provider, fee = excluded.fee, is_free = excluded.is_free,
      open_hours = excluded.open_hours, target = excluded.target, apply_method = excluded.apply_method,
      contact = excluded.contact, description = excluded.description, capacity = excluded.capacity,
      apply_status = excluded.apply_status, bookable = excluded.bookable,
      apply_start_at = excluded.apply_start_at, apply_end_at = excluded.apply_end_at,
      use_start_date = excluded.use_start_date, use_end_date = excluded.use_end_date,
      data_source = excluded.data_source, data_date = excluded.data_date, raw = excluded.raw,
      synced_at = now(), updated_at = now()
    returning 1
  )
  select count(*) into n from upserted;
  return n;
end;
$$;

-- 전체 동기화를 마칠 때: 이번에 받지 못한(출처에서 내려간) 자원 삭제 + 기록
-- 민간 자원은 지우지 않는다
create or replace function public.finish_sync(p_token text, p_source text, p_started_at timestamptz, p_upserted integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform private.check_sync_token(p_token);
  if p_source = 'private' then
    raise exception '민간 자원은 동기화로 지우지 않습니다';
  end if;

  delete from public.resources where source = p_source and synced_at < p_started_at;
  get diagnostics n = row_count;

  update public.sources set last_synced_at = now() where code = p_source;
  insert into public.sync_runs (source, started_at, upserted, removed) values (p_source, p_started_at, p_upserted, n);
  return n;
end;
$$;

revoke all on function private.check_sync_token(text) from public;
revoke all on function public.sync_eshare_batch(text, jsonb, boolean) from public;
revoke all on function public.upsert_resources(text, text, jsonb) from public;
revoke all on function public.finish_sync(text, text, timestamptz, integer) from public;
grant execute on function public.sync_eshare_batch(text, jsonb, boolean) to anon, authenticated;
grant execute on function public.upsert_resources(text, text, jsonb) to anon, authenticated;
grant execute on function public.finish_sync(text, text, timestamptz, integer) to anon, authenticated;

-- ---------- 6) 중복 후보 (화면에는 그대로 두고, 관리할 때 보는 목록) ----------
--  same_booking      : 공유누리 자원이 서울시 공공서비스예약의 같은 예약으로 연결됨
--  same_name_address : 같은 출처 안에서 이름·주소가 같음 (낱개 물품, 기수별 강좌 등)

create or replace view public.duplicate_candidates
with (security_invoker = true) as
  select 'same_booking'::text as kind, e.source, e.name, e.address, 2::bigint as n,
         array[e.id, s.id] as ids
  from public.resources e
  join public.resources s on s.source = 'seoul' and s.external_id = e.ref_external_id
  where e.source = 'eshare'
  union all
  select 'same_name_address', r.source, min(r.name), r.address, count(*), array_agg(r.id order by r.external_id)
  from public.resources r
  group by r.source, lower(btrim(r.name)), r.address
  having count(*) > 1;

grant select on public.duplicate_candidates to anon, authenticated;

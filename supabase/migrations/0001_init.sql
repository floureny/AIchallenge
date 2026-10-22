-- 서로서로: 공유자원 통합 스키마
-- 공유누리(eshare) 수집 자원과 관리자 페이지에서 등록할 민간(private) 자원을 한 테이블에 담는다.

create extension if not exists pg_trgm with schema extensions;

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('eshare', 'private')),
  external_id text,                      -- 공유누리 rsrcNo (민간 자원은 null)
  category text not null check (category in
    ('meeting', 'lecture', 'sports', 'parking', 'culture', 'goods', 'education', 'other')),
  name text not null,
  zip text,
  address text,
  address_detail text,
  sido text,
  sigungu text,
  lat double precision,
  lng double precision,
  booking_url text,                      -- 원래 신청·예약 경로
  image_url text,
  -- 아래는 기획안 표준 양식 항목 (민간·지자체 등록용, 공유누리 API에는 없음)
  provider text,                         -- 운영기관·관리주체
  fee text,
  open_hours text,
  target text,
  apply_method text,
  contact text,
  description text,
  status text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  raw jsonb,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_id)
);

create index resources_category_idx on public.resources (category);
create index resources_region_idx on public.resources (sido, sigungu);
create index resources_name_trgm_idx on public.resources using gin (name extensions.gin_trgm_ops);
create index resources_address_trgm_idx on public.resources using gin (address extensions.gin_trgm_ops);

alter table public.resources enable row level security;

create policy "승인된 자원은 누구나 조회"
  on public.resources for select
  to anon, authenticated
  using (status = 'approved');

-- 수요 분석용 검색 기록 (개인 식별 정보 없음)
create table public.search_logs (
  id bigint generated always as identity primary key,
  query text,
  category text,
  sido text,
  result_count integer,
  created_at timestamptz not null default now()
);

alter table public.search_logs enable row level security;

create policy "검색 기록은 누구나 추가"
  on public.search_logs for insert
  to anon, authenticated
  with check (char_length(coalesce(query, '')) <= 200);

-- 공유누리 동기화: service role 키 없이 토큰으로 보호되는 함수로만 쓴다
create schema if not exists private;

create table private.app_settings (
  key text primary key,
  value text not null
);

create or replace function public.sync_eshare_batch(p_token text, p_rows jsonb, p_overwrite boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'sync_token') then
    raise exception 'invalid sync token';
  end if;

  with rows as (
    select * from jsonb_to_recordset(p_rows) as r(
      external_id text, category text, name text, zip text, address text, address_detail text,
      sido text, sigungu text, lat double precision, lng double precision,
      booking_url text, image_url text, raw jsonb)
  ),
  upserted as (
    insert into public.resources as t
      (source, external_id, category, name, zip, address, address_detail, sido, sigungu,
       lat, lng, booking_url, image_url, raw, synced_at, updated_at)
    select 'eshare', external_id, category, name, zip, address, address_detail, sido, sigungu,
           lat, lng, booking_url, image_url, raw, now(), now()
    from rows
    on conflict (source, external_id) do update set
      category = case when p_overwrite then excluded.category else t.category end,
      name = excluded.name, zip = excluded.zip, address = excluded.address,
      address_detail = excluded.address_detail, sido = excluded.sido, sigungu = excluded.sigungu,
      lat = excluded.lat, lng = excluded.lng, booking_url = excluded.booking_url,
      image_url = excluded.image_url, raw = excluded.raw, synced_at = now(), updated_at = now()
    returning 1
  )
  select count(*) into n from upserted;
  return n;
end;
$$;

revoke all on function public.sync_eshare_batch(text, jsonb, boolean) from public;
grant execute on function public.sync_eshare_batch(text, jsonb, boolean) to anon, authenticated;

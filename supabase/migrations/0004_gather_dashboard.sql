-- 모음터(민간 자원 등록 신청)와 홈 대시보드용 집계

-- 1) 모음터 신청서: 신청(submitted) → 검토(reviewing) → 승인(approved) → 등록·표출(published), 반려(rejected)
--    승인 후 관리자가 resources(source='private')로 옮기고 resource_id를 연결한다.
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  status text not null default 'submitted'
    check (status in ('submitted', 'reviewing', 'approved', 'rejected', 'published')),
  category text not null check (category in
    ('meeting', 'lecture', 'sports', 'parking', 'culture', 'goods', 'education', 'other')),
  name text not null,
  address text not null,
  address_detail text,
  capacity integer,
  open_hours text,
  fee text,
  target text,
  apply_method text,
  provider text not null,            -- 관리주체명 (개인 이름 아님)
  provider_type text,                -- 아파트 관리사무소·교회·상가·기관·기타
  contact text not null,             -- 기관 대표 연락처
  description text,
  review_note text,                  -- 검토 의견·반려 사유
  resource_id uuid references public.resources (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index submissions_status_idx on public.submissions (status, created_at desc);

-- 직접 조회·수정은 막고(관리자 기능은 나중에), 아래 함수로만 신청·조회한다
alter table public.submissions enable row level security;

create or replace function public.submit_resource(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receipt text;
  v_capacity integer;
begin
  if char_length(trim(coalesce(p->>'name', ''))) not between 2 and 100 then
    raise exception '자원 이름은 2~100자로 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'address', ''))) not between 5 and 200 then
    raise exception '주소를 정확히 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'provider', ''))) not between 2 and 100 then
    raise exception '관리주체(기관·단체) 이름을 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'contact', ''))) not between 7 and 50 then
    raise exception '기관 대표 연락처를 입력해 주세요.';
  end if;
  if char_length(coalesce(p->>'description', '')) > 2000 then
    raise exception '설명은 2000자 이내로 입력해 주세요.';
  end if;
  v_capacity := nullif(p->>'capacity', '')::integer;

  insert into public.submissions
    (category, name, address, address_detail, capacity, open_hours, fee, target, apply_method,
     provider, provider_type, contact, description)
  values
    (p->>'category', trim(p->>'name'), trim(p->>'address'), nullif(trim(p->>'address_detail'), ''), v_capacity,
     left(nullif(trim(p->>'open_hours'), ''), 300), left(nullif(trim(p->>'fee'), ''), 200),
     left(nullif(trim(p->>'target'), ''), 200), left(nullif(trim(p->>'apply_method'), ''), 300),
     trim(p->>'provider'), left(nullif(trim(p->>'provider_type'), ''), 50), trim(p->>'contact'),
     nullif(trim(p->>'description'), ''))
  returning receipt_no into v_receipt;

  return v_receipt;
end;
$$;

create or replace function public.submission_status(p_receipt_no text)
returns table (receipt_no text, name text, status text, review_note text, created_at timestamptz, reviewed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.receipt_no, s.name, s.status, s.review_note, s.created_at, s.reviewed_at
  from public.submissions s
  where s.receipt_no = upper(trim(p_receipt_no));
$$;

revoke all on function public.submit_resource(jsonb) from public;
revoke all on function public.submission_status(text) from public;
grant execute on function public.submit_resource(jsonb) to anon, authenticated;
grant execute on function public.submission_status(text) to anon, authenticated;

-- 2) 홈 대시보드 집계

-- 출처·분류별 자원 수 (RLS가 적용되어 승인된 자원만 센다)
create or replace function public.resource_stats()
returns table (source text, category text, n bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.source, r.category, count(*) from public.resources r group by 1, 2;
$$;

-- 많이 찾은 검색어 / 찾았지만 없던 검색어 (2회 이상 나온 것만, 개별 기록은 노출하지 않음)
create or replace function public.popular_searches(p_days integer default 30, p_zero_only boolean default false, p_limit integer default 8)
returns table (query text, n bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select l.query, count(*) as n
  from public.search_logs l
  where l.created_at > now() - make_interval(days => least(p_days, 365))
    and l.query is not null
    and (not p_zero_only or l.result_count = 0)
  group by l.query
  having count(*) >= 2
  order by n desc
  limit least(p_limit, 20);
$$;

grant execute on function public.resource_stats() to anon, authenticated;
grant execute on function public.popular_searches(integer, boolean, integer) to anon, authenticated;

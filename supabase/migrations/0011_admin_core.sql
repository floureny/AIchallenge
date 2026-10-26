-- 관리자 화면 1/2: 관리자 인증, 자원 상태(숨김·병합·갱신 확인), 작업 기록, 조회 기록, 링크 점검, 동기화 기록
-- 관리자 로그인은 서버(/api/admin/login)가 확인하고, DB 함수는 서버만 아는 admin_token으로 보호한다.
-- admin_token 값은 마이그레이션 밖에서 넣는다 (.env.local의 ADMIN_TOKEN과 같게)

-- ---------- 1) 관리자 인증 ----------

-- 관리자 함수 첫 줄에서 부른다: 토큰이 틀리면 오류, 맞으면 작업 기록에 남길 이름을 돌려준다
create or replace function private.require_admin(p_token text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'admin_token') then
    raise exception '관리자 인증이 만료되었어요. 다시 로그인해 주세요.';
  end if;
  return 'admin';
end;
$$;
revoke all on function private.require_admin(text) from public;

-- ---------- 2) 작업 기록 (누가 언제 무엇을 했는지) ----------

create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_email text not null,     -- 관리자 이름 (지금은 하나뿐인 'admin')
  target_type text not null,     -- private / agency / resource / duplicate / import
  target_id text,
  action text not null,
  note text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index admin_actions_target_idx on public.admin_actions (target_type, target_id, created_at desc);
alter table public.admin_actions enable row level security; -- 정책 없음: 함수로만

create or replace function private.log_action(p_admin text, p_type text, p_id text, p_action text, p_note text default null, p_detail jsonb default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.admin_actions (admin_email, target_type, target_id, action, note, detail)
  values (p_admin, p_type, p_id, p_action, p_note, p_detail);
$$;
revoke all on function private.log_action(text, text, text, text, text, jsonb) from public;

-- ---------- 3) 자원: 지자체 등록 출처, 숨김·병합, 갱신 확인 ----------

insert into public.sources (code, name, provider, homepage, license, priority)
values ('local', '지자체 등록', '지자체 담당자', null, null, 0)
on conflict (code) do nothing;

alter table public.resources drop constraint if exists resources_status_check;
alter table public.resources add constraint resources_status_check
  check (status in ('pending', 'approved', 'rejected', 'hidden'));

alter table public.resources
  add column if not exists merged_into uuid references public.resources (id) on delete set null, -- 중복 병합으로 숨긴 경우 남긴 자원
  add column if not exists hidden_reason text,
  add column if not exists verified_at timestamptz,      -- 관리자가 '내용 변동 없음'을 확인한 시각
  add column if not exists application_id uuid;          -- 모음터 신청에서 왔을 때

create index if not exists resources_status_idx on public.resources (status) where status <> 'approved';
create index if not exists resources_application_idx on public.resources (application_id) where application_id is not null;
create index if not exists resources_booking_url_idx on public.resources (booking_url);

-- 마지막 갱신일: 수정·동기화·갱신 확인 중 가장 최근
create or replace function private.last_refreshed(r public.resources)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select greatest(r.updated_at, coalesce(r.synced_at, r.updated_at), coalesce(r.verified_at, r.updated_at));
$$;

-- 데이터 품질 점수: 필수 항목 10개 중 채워진 비율(%)
create or replace function private.quality_missing(r public.resources)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array_remove(array[
    case when coalesce(btrim(r.address), '') = '' then '주소' end,
    case when r.lat is null or r.lng is null then '좌표' end,
    case when coalesce(btrim(r.provider), '') = '' then '운영기관' end,
    case when coalesce(btrim(r.contact), '') = '' then '연락처' end,
    case when coalesce(btrim(r.open_hours), '') = '' then '운영시간' end,
    case when coalesce(btrim(r.fee), '') = '' and r.is_free is null then '요금' end,
    case when coalesce(btrim(r.target), '') = '' then '이용대상' end,
    case when coalesce(btrim(r.booking_url), '') = '' and coalesce(btrim(r.apply_method), '') = '' then '신청방법' end,
    case when coalesce(btrim(r.description), '') = '' then '설명' end,
    case when coalesce(btrim(r.image_url), '') = '' and cardinality(r.photos) = 0 then '사진' end
  ], null);
$$;

create or replace function private.quality_score(r public.resources)
returns integer
language sql
immutable
set search_path = ''
as $$
  select (10 - cardinality(private.quality_missing(r))) * 10;
$$;

revoke all on function private.last_refreshed(public.resources) from public;
revoke all on function private.quality_missing(public.resources) from public;
revoke all on function private.quality_score(public.resources) from public;

-- ---------- 4) 조회 기록 (많이 찾는 자원·지역별 조회수용, 개인 식별 정보 없음) ----------

create table public.resource_events (
  id bigint generated always as identity primary key,
  resource_id uuid not null references public.resources (id) on delete cascade,
  kind text not null check (kind in ('open', 'booking')), -- 카드 펼침 / 예약 누리집 이동
  created_at timestamptz not null default now()
);
create index resource_events_created_idx on public.resource_events (created_at);
create index resource_events_resource_idx on public.resource_events (resource_id, created_at);

alter table public.resource_events enable row level security;
create policy "조회 기록은 누구나 추가"
  on public.resource_events for insert
  to anon, authenticated
  with check (kind in ('open', 'booking'));

-- ---------- 5) 링크 점검 ----------
-- 같은 주소는 한 번만 점검한다. 연속 2번 실패하면 '끊긴 링크', 1번이면 '확인 필요'.

create table public.link_checks (
  url text primary key,
  ok boolean not null,
  status_code integer,
  error text,
  final_url text,
  fail_count integer not null default 0,
  checked_at timestamptz not null default now(),
  last_ok_at timestamptz
);
alter table public.link_checks enable row level security; -- 정책 없음: 함수로만

-- 점검할 주소 목록: 처음 보는 주소(지자체·민간 우선) → 실패한 주소 재점검 → 오래전에 점검한 주소
create or replace function public.link_check_queue(p_token text, p_limit integer default 300)
returns table (url text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_admin(p_token);
  return query
  with urls as (
    select r.booking_url as url,
           min(case r.source when 'local' then 0 when 'private' then 1 when 'opendata' then 2 when 'seoul' then 3 else 4 end) as rank
    from public.resources r
    where r.status <> 'hidden' and r.booking_url ~* '^https?://'
    group by r.booking_url
  )
  select u.url
  from urls u
  left join public.link_checks c on c.url = u.url
  where c.url is null
     or (not c.ok and c.checked_at < now() - interval '20 hours')
     or c.checked_at < now() - interval '14 days'
  order by (c.url is null) desc, (c.ok is false) desc, u.rank, c.checked_at nulls first
  limit least(greatest(p_limit, 1), 2000);
end;
$$;

create or replace function public.link_check_save(p_token text, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform private.require_admin(p_token);
  with rows as (
    select * from jsonb_to_recordset(p_rows) as r(url text, ok boolean, status_code integer, error text, final_url text)
  ),
  saved as (
    insert into public.link_checks as t (url, ok, status_code, error, final_url, fail_count, checked_at, last_ok_at)
    select url, ok, status_code, left(error, 300), left(final_url, 1000), case when ok then 0 else 1 end, now(),
           case when ok then now() end
    from rows where url is not null
    on conflict (url) do update set
      ok = excluded.ok, status_code = excluded.status_code, error = excluded.error, final_url = excluded.final_url,
      fail_count = case when excluded.ok then 0 else t.fail_count + 1 end,
      checked_at = now(), last_ok_at = coalesce(excluded.last_ok_at, t.last_ok_at)
    returning 1
  )
  select count(*) into n from saved;
  return n;
end;
$$;

revoke all on function public.link_check_queue(text, integer) from public;
revoke all on function public.link_check_save(text, jsonb) from public;
grant execute on function public.link_check_queue(text, integer) to anon, authenticated;
grant execute on function public.link_check_save(text, jsonb) to anon, authenticated;

-- ---------- 6) 동기화 기록: 성공·실패 모두 남긴다 (동기화 스크립트가 SYNC_TOKEN으로 호출) ----------

alter table public.sync_runs
  add column if not exists status text not null default 'success' check (status in ('success', 'failed')),
  add column if not exists error text,
  add column if not exists note text;

create or replace function public.log_sync_run(p_token text, p_source text, p_started_at timestamptz, p_upserted integer,
                                               p_status text, p_error text default null, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.check_sync_token(p_token);
  if p_status not in ('success', 'failed') then
    raise exception 'invalid status';
  end if;
  insert into public.sync_runs (source, started_at, upserted, status, error, note)
  values (p_source, p_started_at, p_upserted, p_status, left(p_error, 2000), left(p_note, 500));
  if p_status = 'success' then
    update public.sources set last_synced_at = now() where code = p_source;
  end if;
end;
$$;

revoke all on function public.log_sync_run(text, text, timestamptz, integer, text, text, text) from public;
grant execute on function public.log_sync_run(text, text, timestamptz, integer, text, text, text) to anon, authenticated;

-- 동기화 마무리: 지자체 등록·민간 자원은 지우지 않는다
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
  if p_source in ('private', 'local') then
    raise exception '직접 등록한 자원은 동기화로 지우지 않습니다';
  end if;

  delete from public.resources where source = p_source and synced_at < p_started_at;
  get diagnostics n = row_count;

  update public.sources set last_synced_at = now() where code = p_source;
  insert into public.sync_runs (source, started_at, upserted, removed) values (p_source, p_started_at, p_upserted, n);
  return n;
end;
$$;

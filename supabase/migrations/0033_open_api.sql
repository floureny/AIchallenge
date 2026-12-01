-- 0033 Open API: 서울시 체육시설 예약 정보를 외부 서버에 인증키로 제공
--   인증키는 서버(/api/openapi/keys)가 만들고, DB에는 해시(sha256)와 앞 8자만 저장한다 (원문은 발급 화면에 한 번만 보임).
--   발급·사용 확인은 submit_token을 아는 서버만 부를 수 있다. 관리자 목록·중지는 admin_token.
--   제공 데이터(resources·resource_schedules·resource_slots)는 이미 공개 조회 정책이 있어 표 권한은 바꾸지 않는다.

-- ---------- 1) 인증키 ----------
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  key_prefix text not null,                       -- 화면 표시용 앞 8자
  key_hash text not null unique,                  -- sha256(인증키) hex
  org text not null check (char_length(org) between 2 and 60),          -- 기관·서비스 이름
  purpose text not null check (char_length(purpose) between 5 and 300), -- 활용 목적
  status text not null default 'active' check (status in ('active', 'revoked')),
  daily_limit integer not null default 1000 check (daily_limit between 1 and 100000),
  ip_hash text,
  captcha_jti text unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists api_keys_ip_idx on public.api_keys (ip_hash, created_at);
alter table public.api_keys enable row level security;   -- 정책 없음: 함수로만 접근

-- ---------- 2) 하루 호출 수 ----------
create table if not exists public.api_usage (
  key_id uuid not null references public.api_keys (id) on delete cascade,
  day date not null,
  calls integer not null default 0,
  primary key (key_id, day)
);
alter table public.api_usage enable row level security;

create or replace function private.check_submit_token(p_token text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
end;
$$;
revoke all on function private.check_submit_token(text) from public;

-- ---------- 3) 발급: 같은 접속지 하루 3건 ----------
create or replace function public.openapi_issue_key(
  p_token text, p jsonb, p_key_hash text, p_key_prefix text, p_ip_hash text, p_jti text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_org text := btrim(coalesce(p->>'org', ''));
  v_purpose text := btrim(coalesce(p->>'purpose', ''));
  v_row public.api_keys;
begin
  perform private.check_submit_token(p_token);
  if p_ip_hash is null or p_jti is null or coalesce(p_key_hash, '') !~ '^[0-9a-f]{64}$' or char_length(coalesce(p_key_prefix, '')) <> 8 then
    raise exception 'invalid request';
  end if;
  if (select count(*) from public.api_keys where ip_hash = p_ip_hash and created_at >= v_today_start) >= 3 then
    raise exception 'RATE_LIMIT';
  end if;
  if char_length(v_org) not between 2 and 60 then
    raise exception '기관·서비스 이름을 2~60자로 입력해 주세요.';
  end if;
  if char_length(v_purpose) not between 5 and 300 then
    raise exception '활용 목적을 5~300자로 입력해 주세요.';
  end if;
  if coalesce((p->>'agree')::boolean, false) is not true then
    raise exception '이용 약관에 동의해 주세요.';
  end if;

  insert into public.api_keys (key_prefix, key_hash, org, purpose, ip_hash, captcha_jti)
  values (p_key_prefix, p_key_hash, v_org, v_purpose, p_ip_hash, p_jti)
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'prefix', v_row.key_prefix, 'org', v_row.org,
                            'daily_limit', v_row.daily_limit, 'created_at', v_row.created_at);
end;
$$;
revoke all on function public.openapi_issue_key(text, jsonb, text, text, text, text) from public;
grant execute on function public.openapi_issue_key(text, jsonb, text, text, text, text) to anon, authenticated;

-- ---------- 4) 사용 확인: 키 상태 확인 + 오늘 호출 수 1 증가 ----------
--   결과 code: ok | invalid | revoked | limit
create or replace function public.openapi_use_key(p_token text, p_key_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys;
  v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_calls integer;
begin
  perform private.check_submit_token(p_token);
  select * into v_key from public.api_keys where key_hash = p_key_hash;
  if not found then
    return jsonb_build_object('code', 'invalid');
  end if;
  if v_key.status <> 'active' then
    return jsonb_build_object('code', 'revoked');
  end if;

  insert into public.api_usage as u (key_id, day, calls) values (v_key.id, v_day, 1)
  on conflict (key_id, day) do update set calls = u.calls + 1
  returning calls into v_calls;

  if v_calls > v_key.daily_limit then
    return jsonb_build_object('code', 'limit', 'limit', v_key.daily_limit);
  end if;
  update public.api_keys set last_used_at = now() where id = v_key.id;
  return jsonb_build_object('code', 'ok', 'limit', v_key.daily_limit, 'remaining', v_key.daily_limit - v_calls);
end;
$$;
revoke all on function public.openapi_use_key(text, text) from public;
grant execute on function public.openapi_use_key(text, text) to anon, authenticated;

-- ---------- 5) 메인·안내 화면용 요약 (누구나) ----------
create or replace function public.openapi_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'services', (select count(*) from public.resources r
                 where r.source = 'seoul' and r.category = 'sports' and r.status = 'approved'),
    'facilities', (select count(distinct s.place_key) from public.resource_schedules s
                   join public.resources r on r.id = s.resource_id and r.status = 'approved'
                   where r.source = 'seoul' and r.category = 'sports'),
    'slot_from', (select min(slot_date) from public.resource_slots),
    'slot_to', (select max(slot_date) from public.resource_slots),
    'keys', (select count(*) from public.api_keys where status = 'active')
  );
$$;
revoke all on function public.openapi_overview() from public;
grant execute on function public.openapi_overview() to anon, authenticated;

-- ---------- 6) 관리자: 키 목록·중지/재사용 ----------
create or replace function public.admin_openapi_keys(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Asia/Seoul')::date;
begin
  perform private.require_admin(p_token);
  return jsonb_build_object(
    'keys', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', k.id, 'prefix', k.key_prefix, 'org', k.org, 'purpose', k.purpose, 'status', k.status,
               'daily_limit', k.daily_limit, 'created_at', k.created_at, 'last_used_at', k.last_used_at,
               'revoked_at', k.revoked_at,
               'today', coalesce((select u.calls from public.api_usage u where u.key_id = k.id and u.day = v_day), 0),
               'total', coalesce((select sum(u.calls) from public.api_usage u where u.key_id = k.id), 0))
             order by k.created_at desc)
      from public.api_keys k), '[]'::jsonb),
    'today_calls', coalesce((select sum(calls) from public.api_usage where day = v_day), 0),
    'week', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'calls', coalesce(x.calls, 0)) order by d.day)
      from (select (v_day - i) as day from generate_series(0, 6) as i) d
      left join (select u.day, sum(u.calls) as calls from public.api_usage u group by u.day) x on x.day = d.day), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_openapi_keys(text) from public;
grant execute on function public.admin_openapi_keys(text) to anon, authenticated;

create or replace function public.admin_openapi_set_key(p_token text, p_id uuid, p_status text, p_daily_limit integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
begin
  if p_status not in ('active', 'revoked') then
    raise exception '상태 값이 올바르지 않아요.';
  end if;
  if p_daily_limit is not null and p_daily_limit not between 1 and 100000 then
    raise exception '하루 한도는 1~100,000회로 정해 주세요.';
  end if;
  update public.api_keys
  set status = p_status,
      revoked_at = case when p_status = 'revoked' then now() else null end,
      daily_limit = coalesce(p_daily_limit, daily_limit)
  where id = p_id;
  if not found then
    raise exception '인증키를 찾을 수 없어요.';
  end if;
  perform private.log_action(v_admin, 'api_key', p_id::text, 'status:' || p_status,
                             case when p_daily_limit is not null then '하루 한도 ' || p_daily_limit end);
end;
$$;
revoke all on function public.admin_openapi_set_key(text, uuid, text, integer) from public;
grant execute on function public.admin_openapi_set_key(text, uuid, text, integer) to anon, authenticated;

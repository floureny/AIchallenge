-- 서울시 체육시설 시간대별 예약 현황 (지금은 예시 데이터)
-- 서울시 공공서비스예약 API는 시간대별 빈자리를 주지 않는다. 운영 규칙(요일·운영시간·이용 기간)은 실제 자료에서 뽑고,
-- 빈자리 여부는 시연용 예시(data_kind='sample')로 만든다. 나중에 실제 자료가 들어오면 data_kind='live'로 넣으면
-- 화면·AI 검색은 그대로 쓴다 (예시 표시만 사라진다).
--   시설(장소, PLACENM) └ 예약 서비스(resources 1건: 평일/주말·월별 회차) └ 시간 슬롯(resource_slots)

-- ---------- 1) 운영 규칙: 예약 서비스마다 한 줄 ----------

create table if not exists public.resource_schedules (
  resource_id uuid primary key references public.resources (id) on delete cascade,
  place_key text not null,          -- 같은 시설 묶음 (서울시 PLACENM, 예: 잠실종합운동장>풋살경기장)
  weekdays smallint[] not null,     -- 운영 요일 (ISO: 1=월 … 7=일). 서비스 이름의 [평일]·[주말] 등에서 뽑는다
  open_time time not null,          -- 운영 시작·끝 (서울시 V_MIN·V_MAX)
  close_time time not null,
  slot_minutes smallint not null,   -- 예약 한 칸 길이 (풋살·축구 120분, 테니스·배드민턴 60분)
  valid_from date,                  -- 이용 기간
  valid_to date,
  updated_at timestamptz not null default now()
);
create index if not exists resource_schedules_place_idx on public.resource_schedules (place_key);

alter table public.resource_schedules enable row level security;
drop policy if exists "운영 규칙은 누구나 조회" on public.resource_schedules;
create policy "운영 규칙은 누구나 조회" on public.resource_schedules for select to anon, authenticated using (true);

-- ---------- 2) 시간 슬롯: 예시·실제 구분 ----------

alter table public.resource_slots
  add column if not exists data_kind text not null default 'sample' check (data_kind in ('sample', 'live')),
  add column if not exists generated_at timestamptz not null default now();
create index if not exists resource_slots_date_idx on public.resource_slots (slot_date, resource_id);

-- ---------- 3) 이름·분류에서 규칙 뽑기 ----------

-- 예: "[평일새벽.야간]" → 월~금, "토/일/공휴일" → 토·일, "월-토 야간" → 월~토, "평일야간, 주말" → 매일
create or replace function private.parse_weekdays(p_name text)
returns smallint[]
language sql
immutable
as $$
  select (case
    when p_name ~ '월\s*[-~]\s*토' then '{1,2,3,4,5,6}'
    when p_name ~ '(평일|월\s*[-~]\s*금)' and p_name ~ '(주말|공휴일|토요일|일요일|토\s*[/·,]\s*일)' then '{1,2,3,4,5,6,7}'
    when p_name ~ '(평일|월\s*[-~]\s*금)' then '{1,2,3,4,5}'
    when p_name ~ '(주말|공휴일|토요일|일요일|토\s*[/·,]\s*일)' then '{6,7}'
    else '{1,2,3,4,5,6,7}' end)::smallint[];
$$;

create or replace function private.slot_minutes_for(p_class text)
returns smallint
language sql
immutable
as $$
  select (case when coalesce(p_class, '') ~ '(테니스|배드민턴|탁구|피클볼|파크골프|수영)' then 60 else 120 end)::smallint;
$$;

revoke all on function private.parse_weekdays(text) from public;
revoke all on function private.slot_minutes_for(text) from public;

-- ---------- 4) 매일 새로 만들기 (오늘부터 14일) ----------
-- 접수중: 평일 낮 70% · 평일 저녁(18시~) 40% · 주말 30%가 비어 있게. 같은 칸은 항상 같은 결과(해시)라 같은 질문엔 같은 답.
-- 예약마감: 모두 예약됨. 접수종료·안내중·예약일시중지: 슬롯을 만들지 않는다 (지금 신청할 수 없음).

create or replace function public.refresh_seoul_sports_slots()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  n integer;
begin
  insert into public.resource_schedules as s
    (resource_id, place_key, weekdays, open_time, close_time, slot_minutes, valid_from, valid_to, updated_at)
  select r.id, coalesce(nullif(btrim(r.raw->>'PLACENM'), ''), r.name), private.parse_weekdays(r.name),
         (r.raw->>'V_MIN')::time, (r.raw->>'V_MAX')::time, private.slot_minutes_for(r.class_name),
         r.use_start_date, r.use_end_date, now()
  from public.resources r
  where r.source = 'seoul' and r.category = 'sports' and r.status = 'approved'
    and r.raw->>'V_MIN' ~ '^\d{1,2}:\d{2}$' and r.raw->>'V_MAX' ~ '^\d{1,2}:\d{2}$'
    and (r.raw->>'V_MAX')::time > (r.raw->>'V_MIN')::time
  on conflict (resource_id) do update set
    place_key = excluded.place_key, weekdays = excluded.weekdays, open_time = excluded.open_time,
    close_time = excluded.close_time, slot_minutes = excluded.slot_minutes, valid_from = excluded.valid_from,
    valid_to = excluded.valid_to, updated_at = now();

  -- 이번에 대상이 아니게 된 서비스(숨김·운영시간 없음 등)는 규칙을 지운다
  delete from public.resource_schedules where updated_at < now();

  delete from public.resource_slots where data_kind = 'sample';

  insert into public.resource_slots (resource_id, slot_date, start_time, end_time, status, data_kind, generated_at, synced_at)
  select s.resource_id, d::date, t::time, (t + make_interval(mins => s.slot_minutes))::time,
         case
           when r.apply_status = '예약마감' then 'booked'
           when (hashtext(s.resource_id::text || d::date::text || t::time::text) & 2147483647) % 100 <
                case when extract(isodow from d) in (6, 7) then 30 when t::time >= time '18:00' then 40 else 70 end
             then 'available'
           else 'booked'
         end,
         'sample', now(), now()
  from public.resource_schedules s
  join public.resources r on r.id = s.resource_id
  cross join lateral generate_series(
    greatest(v_today, coalesce(s.valid_from, v_today))::timestamp,
    least(v_today + 13, coalesce(s.valid_to, v_today + 13))::timestamp,
    interval '1 day') as d
  cross join lateral generate_series(
    d::date + s.open_time,
    d::date + s.close_time - make_interval(mins => s.slot_minutes),
    make_interval(mins => s.slot_minutes)) as t
  where r.apply_status in ('접수중', '예약마감')
    and extract(isodow from d)::smallint = any(s.weekdays)
  on conflict (resource_id, slot_date, start_time) do nothing; -- 실제(live) 자료가 있으면 그대로 둔다

  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.refresh_seoul_sports_slots() from public, anon, authenticated;

-- ---------- 5) 화면·AI가 읽는 함수 ----------

-- 카드의 '예약 현황' 줄: 자원별 날짜마다 빈 칸 수 / 전체 칸 수 (규칙이 있는 자원만 돌려준다)
create or replace function public.slot_week_summary(p_ids uuid[], p_from date default null, p_days integer default 7)
returns table (resource_id uuid, data_kind text, days jsonb)
language sql
stable
set search_path = ''
as $$
  with dates as (
    select (coalesce(p_from, (now() at time zone 'Asia/Seoul')::date) + i)::date as d
    from generate_series(0, least(greatest(p_days, 1), 14) - 1) as i
  )
  select s.resource_id,
         coalesce(min(x.kind), 'sample'), -- 실제 자료가 하나라도 있으면 live
         jsonb_agg(jsonb_build_object('date', x.d, 'free', x.free, 'total', x.total) order by x.d)
  from public.resource_schedules s
  cross join lateral (
    select dt.d, count(sl.resource_id) filter (where sl.status = 'available') as free, count(sl.resource_id) as total,
           min(sl.data_kind) as kind
    from dates dt
    left join public.resource_slots sl on sl.resource_id = s.resource_id and sl.slot_date = dt.d
    group by dt.d
  ) x
  where s.resource_id = any(p_ids)
  group by s.resource_id;
$$;

-- AI 검색: 기간·종목·구·시간대 조건으로 시설마다 빈 칸이 가장 많은 서비스 하나씩
-- p_class는 정규식(예: '풋살|축구')이며 서버가 글자만 남겨 넘긴다
create or replace function public.find_open_slots(
  p_from date, p_to date, p_class text default null, p_sigungu text default null,
  p_time_from time default null, p_time_to time default null, p_limit integer default 8)
returns table (resource_id uuid, place_key text, free_count integer, total_count integer, slots jsonb)
language sql
stable
set search_path = ''
as $$
  with cand as (
    select s.resource_id, s.place_key,
           count(*) filter (where sl.status = 'available') as free_count, count(*) as total_count,
           jsonb_agg(jsonb_build_object('date', sl.slot_date, 'start', to_char(sl.start_time, 'HH24:MI'),
                       'end', to_char(sl.end_time, 'HH24:MI'), 'status', sl.status, 'kind', sl.data_kind)
                     order by sl.slot_date, sl.start_time) as slots
    from public.resource_schedules s
    join public.resources r on r.id = s.resource_id and r.status = 'approved'
    join public.resource_slots sl on sl.resource_id = s.resource_id
      and sl.slot_date between p_from and least(p_to, p_from + 13)
      and (p_time_from is null or sl.end_time > p_time_from or sl.end_time = time '00:00')
      and (p_time_to is null or sl.start_time < p_time_to)
    where (p_class is null or r.class_name ~* p_class or r.name ~* p_class)
      and (p_sigungu is null or r.sigungu = p_sigungu)
    group by s.resource_id, s.place_key
  ),
  best as (
    select distinct on (c.place_key) c.* from cand c order by c.place_key, c.free_count desc, c.resource_id
  )
  select b.resource_id, b.place_key, b.free_count::integer, b.total_count::integer, b.slots
  from best b
  order by b.free_count desc, b.place_key
  limit least(greatest(p_limit, 1), 20);
$$;

revoke all on function public.slot_week_summary(uuid[], date, integer) from public;
revoke all on function public.find_open_slots(date, date, text, text, time, time, integer) from public;
grant execute on function public.slot_week_summary(uuid[], date, integer) to anon, authenticated;
grant execute on function public.find_open_slots(date, date, text, text, time, time, integer) to anon, authenticated;

-- ---------- 6) 매일 00:10(한국시간) 자동으로 새로 만들기 + 지금 한 번 만들기 ----------

create extension if not exists pg_cron;
select cron.schedule('seoul-sports-sample-slots', '10 15 * * *', $$select public.refresh_seoul_sports_slots()$$);

select public.refresh_seoul_sports_slots() as created_slots;

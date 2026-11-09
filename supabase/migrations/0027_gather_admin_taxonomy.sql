-- 관리자 모음터 접수함을 주민 화면과 같은 분류(중분류 공간·물품·교육·강좌 → 소분류)로
--   mid(중분류): space · goods · education
--   sub(소분류): 공간·교육 = 자원 분류(meeting·lecture·sports·culture·parking·other·education)
--                물품       = baby·clothes·books·tools·camping·other
--   기관 신청은 등록한 자원 종류로 나눈다 (주차장·회의실 → 공간, 물품 → 물품의 소분류, 강좌 → 교육·강좌)
--   육아용품 기부는 물품 › 육아용품
-- 0021의 함수를 바꾼다 (반환 칸이 달라져 지우고 다시 만든다)

drop function if exists public.admin_gather_inbox(text, text, text, text, text, integer, integer);
drop function if exists public.admin_gather_summary(text, text);
drop function if exists private.gather_items();

create function private.gather_items()
returns table (kind text, id uuid, receipt_no text, mid text, sub text, item_code text, title text, who text, place text,
               step integer, state text, raw_status text, created_at timestamptz, updated_at timestamptz, is_demo boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select 'org', s.id, s.receipt_no,
         case s.category when 'goods' then 'goods' when 'education' then 'education' else 'space' end,
         case when s.category = 'goods' then private.goods_sub('goods', s.name, null) else s.category end,
         s.category, s.name, s.provider,
         nullif(btrim(split_part(s.address, ' ', 1) || ' ' || split_part(s.address, ' ', 2)), ''),
         case s.status when 'submitted' then 1 when 'reviewing' then 2 when 'approved' then 3 when 'published' then 4 end,
         case s.status when 'rejected' then 'rejected' when 'published' then 'done' else 'active' end,
         s.status, s.created_at, s.updated_at, s.is_demo
  from public.submissions s
  union all
  select 'donation', d.id, d.receipt_no, 'goods', 'baby', d.item_type, it.name || coalesce(' · ' || d.model, ''),
         left(p.name, 1) || repeat('*', greatest(char_length(p.name) - 1, 1)), dp.name,
         case x.st when 'submitted' then 0 when 'received' then 1 when 'inspecting' then 2 when 'awaiting_approval' then 3 when 'passed' then 4 end,
         case when x.st in ('rejected', 'expired') then x.st when x.st = 'passed' then 'done' else 'active' end,
         x.st, d.created_at, d.updated_at, d.is_demo
  from public.baby_donations d
  cross join lateral (select case when d.status = 'submitted' and d.expires_at < now() then 'expired' else d.status end as st) x
  join public.baby_item_types it on it.code = d.item_type
  join public.baby_depots dp on dp.id = d.depot_id
  join private.persons p on p.id = d.person_id
  union all
  select 'goods', g.id, g.receipt_no, 'goods', g.category, null, g.item_name || coalesce(' · ' || g.model, ''),
         left(p.name, 1) || repeat('*', greatest(char_length(p.name) - 1, 1)), dp.name,
         case x.st when 'submitted' then 0 when 'received' then 1 when 'inspecting' then 2 when 'approved' then 3 when 'published' then 4 end,
         case when x.st in ('rejected', 'expired') then x.st when x.st = 'published' then 'done' else 'active' end,
         x.st, g.created_at, g.updated_at, g.is_demo
  from public.personal_goods g
  cross join lateral (select case when g.status = 'submitted' and g.expires_at < now() then 'expired' else g.status end as st) x
  join public.baby_depots dp on dp.id = g.depot_id
  join private.persons p on p.id = g.person_id;
$$;
revoke all on function private.gather_items() from public;

-- ---------- 목록 ----------
-- p_mid: null · space · goods · education / p_sub: 소분류 / p_kind: org · donation · goods
-- p_step: null · stale · '0'~'4' · rejected · expired

create function public.admin_gather_inbox(p_token text,
  p_mid text default null, p_sub text default null, p_kind text default null, p_step text default null, p_q text default null,
  p_page integer default 1, p_size integer default 20)
returns table (kind text, id uuid, receipt_no text, mid text, sub text, item_code text, title text, who text, place text,
               step integer, state text, raw_status text, created_at timestamptz, updated_at timestamptz,
               is_demo boolean, idle_days integer, stale boolean, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_size integer := least(greatest(coalesce(p_size, 20), 1), 100);
begin
  perform private.require_admin(p_token);
  return query
  with marked as (
    select i.*, (i.state = 'active' and i.updated_at < now() - interval '7 days') as stale
    from private.gather_items() i
  )
  select m.kind, m.id, m.receipt_no, m.mid, m.sub, m.item_code, m.title, m.who, m.place, m.step, m.state, m.raw_status,
         m.created_at, m.updated_at, m.is_demo, extract(day from now() - m.updated_at)::integer, m.stale, count(*) over ()
  from marked m
  where (p_mid is null or m.mid = p_mid)
    and (p_sub is null or m.sub = p_sub)
    and (p_kind is null or m.kind = p_kind)
    and (p_step is null
         or (p_step = 'stale' and m.stale)
         or (p_step in ('rejected', 'expired') and m.state = p_step)
         or (p_step ~ '^[0-4]$' and m.step = p_step::integer and m.state in ('active', 'done')))
    and (p_q is null or m.title ilike '%' || p_q || '%' or m.who ilike '%' || p_q || '%' or m.receipt_no = upper(btrim(p_q)))
  order by (m.state = 'active') desc,
           case when m.state = 'active' then m.created_at end asc,
           m.created_at desc
  limit v_size offset (greatest(coalesce(p_page, 1), 1) - 1) * v_size;
end;
$$;

-- ---------- 요약 (대시보드·탭·분류 칩 숫자) ----------
-- by_mid / by_sub('goods:baby' 형식): 처리할 건(진행 중) 수, 분류 필터와 무관하게 전체 기준

create function public.admin_gather_summary(p_token text, p_mid text default null, p_sub text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return (
    with m as (
      select i.*, (i.state = 'active' and i.updated_at < now() - interval '7 days') as stale
      from private.gather_items() i
    ),
    f as (select * from m where (p_mid is null or m.mid = p_mid) and (p_sub is null or m.sub = p_sub))
    select jsonb_build_object(
      'total', (select count(*) from f),
      'active', (select count(*) from f where state = 'active'),
      'stale', (select count(*) from f where stale),
      'rejected', (select count(*) from f where state = 'rejected'),
      'expired', (select count(*) from f where state = 'expired'),
      'by_step', (select jsonb_object_agg(s::text, (select count(*) from f where f.step = s and f.state in ('active', 'done')))
                  from generate_series(0, 4) s),
      'by_mid', coalesce((select jsonb_object_agg(mid, n) from (select mid, count(*) as n from m where state = 'active' group by mid) g), '{}'),
      'by_sub', coalesce((select jsonb_object_agg(mid || ':' || sub, n) from (select mid, sub, count(*) as n from m where state = 'active' group by mid, sub) g), '{}'),
      'oldest_stale', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'title', title, 'who', who, 'mid', mid, 'sub', sub,
                                    'step', step, 'idle_days', extract(day from now() - updated_at)::integer) order by updated_at)
                                from (select * from f where stale order by updated_at limit 5) x), '[]')
    )
  );
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_gather_inbox(text, text, text, text, text, text, integer, integer)',
    'public.admin_gather_summary(text, text, text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;

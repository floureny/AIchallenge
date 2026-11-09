-- 관리자 모음터 통합 접수함
-- 기관 자원 등록(submissions) · 육아용품 기부(baby_donations) · 개인 물품(personal_goods)을 한 목록으로 본다.
-- 단계는 주민 화면과 같은 5칸: 0 신청 → 1 접수 → 2 검수 → 3 승인 → 4 등록·표출 (반려·기한 만료는 칸 밖)
--   기관:   submitted 1 · reviewing 2 · approved 3 · published 4   (기관 신청은 접수번호가 나오면 접수된 것으로 본다)
--   기부:   submitted 0 · received 1 · inspecting 2 · awaiting_approval 3 · passed 4
--   개인:   submitted 0 · received 1 · inspecting 2 · approved 3 · published 4
-- 분류(group)는 모음터 등록 화면과 같다: baby · clothes · books · tools · camping · other (개인) / org (기관)
-- 개인 물품도 현장 작업자가 반입·검수한다 (worker_goods_*). 작업자 검수 결과는 personal_goods.inspection에 남고,
-- 담당자가 그 결과를 보고 승인 → 나눔터 등록한다.

alter table public.personal_goods add column if not exists inspection jsonb;  -- {worker, result: pass|fail, checklist, note, at}

create or replace function private.gather_items()
returns table (kind text, id uuid, receipt_no text, grp text, item_code text, title text, who text, place text,
               step integer, state text, raw_status text, created_at timestamptz, updated_at timestamptz, is_demo boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select 'org', s.id, s.receipt_no, 'org', s.category, s.name, s.provider,
         nullif(btrim(split_part(s.address, ' ', 1) || ' ' || split_part(s.address, ' ', 2)), ''),
         case s.status when 'submitted' then 1 when 'reviewing' then 2 when 'approved' then 3 when 'published' then 4 end,
         case s.status when 'rejected' then 'rejected' when 'published' then 'done' else 'active' end,
         s.status, s.created_at, s.updated_at, s.is_demo
  from public.submissions s
  union all
  select 'donation', d.id, d.receipt_no, 'baby', d.item_type, it.name || coalesce(' · ' || d.model, ''),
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
  select 'goods', g.id, g.receipt_no, g.category, null, g.item_name || coalesce(' · ' || g.model, ''),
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
-- p_group: null(전체) · 'org' · 'baby' · 'clothes' · 'books' · 'tools' · 'camping' · 'other'
-- p_kind:  null · 'org' · 'donation' · 'goods'
-- p_step:  null(전체) · 'stale'(7일 넘게 처리 없음) · '0'~'4' · 'rejected' · 'expired'
-- 처리할 건(진행 중)은 오래된 순으로 먼저, 나머지는 최근 순

create or replace function public.admin_gather_inbox(p_token text,
  p_group text default null, p_kind text default null, p_step text default null, p_q text default null,
  p_page integer default 1, p_size integer default 20)
returns table (kind text, id uuid, receipt_no text, grp text, item_code text, title text, who text, place text,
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
  select m.kind, m.id, m.receipt_no, m.grp, m.item_code, m.title, m.who, m.place, m.step, m.state, m.raw_status,
         m.created_at, m.updated_at, m.is_demo, extract(day from now() - m.updated_at)::integer, m.stale, count(*) over ()
  from marked m
  where (p_group is null or m.grp = p_group)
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

-- ---------- 요약 (대시보드·탭 숫자) ----------

create or replace function public.admin_gather_summary(p_token text, p_group text default null)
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
    f as (select * from m where p_group is null or m.grp = p_group)
    select jsonb_build_object(
      'total', (select count(*) from f),
      'active', (select count(*) from f where state = 'active'),
      'stale', (select count(*) from f where stale),
      'rejected', (select count(*) from f where state = 'rejected'),
      'expired', (select count(*) from f where state = 'expired'),
      'by_step', (select jsonb_object_agg(s::text, (select count(*) from f where f.step = s and f.state in ('active', 'done')))
                  from generate_series(0, 4) s),
      -- 분류별 진행 중 건수 (분류 칩에 표시, 분류 필터와 무관하게 전체 기준)
      'by_group', coalesce((select jsonb_object_agg(grp, n) from (select grp, count(*) as n from m where state = 'active' group by grp) g), '{}'),
      'oldest_stale', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'title', title, 'who', who, 'grp', grp,
                                    'step', step, 'idle_days', extract(day from now() - updated_at)::integer) order by updated_at)
                                from (select * from f where stale order by updated_at limit 5) x), '[]')
    )
  );
end;
$$;

-- ---------- 개인 물품 한 건 (상세 화면, 연락처 열람 기록) ----------

create or replace function public.admin_baby_goods_get(p_token text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  v jsonb;
  v_person uuid;
begin
  select jsonb_build_object('id', g.id, 'receipt_no', g.receipt_no, 'category', g.category, 'item_name', g.item_name,
           'model', g.model, 'made_year', g.made_year, 'condition', g.condition, 'description', g.description, 'photos', g.photos,
           'delivery', g.delivery, 'pickup_time', g.pickup_time, 'depot', d.name,
           'status', case when g.status = 'submitted' and g.expires_at < now() then 'expired' else g.status end,
           'reject_reason', g.reject_reason, 'use_count', g.use_count, 'listed', coalesce(r.status = 'approved', false),
           'inspection', g.inspection, 'is_demo', g.is_demo,
           'created_at', g.created_at, 'expires_at', g.expires_at,
           'donor', left(p.name, 1) || repeat('*', greatest(char_length(p.name) - 1, 1)),
           'person', jsonb_build_object('name', p.name, 'phone', p.phone, 'address', p.address, 'verified_via', p.verified_via)),
         g.person_id
    into v, v_person
  from public.personal_goods g
  join public.baby_depots d on d.id = g.depot_id
  join private.persons p on p.id = g.person_id
  left join public.resources r on r.id = g.resource_id
  where g.id = p_id;
  if v_person is not null then
    insert into private.person_access_logs (person_id, viewer, purpose) values (v_person, v_admin, '개인 물품 상세 확인');
  end if;
  return v;
end;
$$;

-- ---------- 현장 작업자: 개인 물품 반입·검수 ----------
-- 육아용품 기부(worker_receive / worker_inspect)와 같은 흐름. 작업자 이름은 서버가 쿠키에서 정한다.

create or replace function public.worker_goods_receive(p_token text, p_worker text, p_receipt_no text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.personal_goods;
begin
  perform private.require_admin(p_token);
  select * into g from public.personal_goods where receipt_no = upper(btrim(p_receipt_no)) for update;
  if g.id is null then
    raise exception '접수번호를 찾을 수 없어요.';
  end if;
  if g.status <> 'submitted' then
    raise exception '이미 반입 처리된 물품이에요.';
  end if;
  update public.personal_goods set status = 'received', updated_at = now() where id = g.id;
  update private.persons set address = null where id = g.person_id;  -- 수거 주소는 반입되면 바로 지운다
  perform private.log_work(p_worker, 'receive', g.receipt_no);
end;
$$;

-- 작업자 1차 검수: 합격·불합격 결과를 남기고 담당자 승인을 기다린다 (상태는 '검수')
create or replace function public.worker_goods_inspect(p_token text, p_worker text, p_receipt_no text, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.personal_goods;
begin
  perform private.require_admin(p_token);
  select * into g from public.personal_goods where receipt_no = upper(btrim(p_receipt_no)) for update;
  if g.id is null then
    raise exception '접수번호를 찾을 수 없어요.';
  end if;
  if g.status not in ('received', 'inspecting') then
    raise exception '반입 확인을 먼저 해 주세요.';
  end if;
  if coalesce(p->>'result', '') not in ('pass', 'fail') then
    raise exception '검수 결과(합격·불합격)를 골라 주세요.';
  end if;
  update public.personal_goods
  set status = 'inspecting',
      inspection = jsonb_build_object('worker', p_worker, 'result', p->>'result', 'checklist', coalesce(p->'checklist', '{}'),
                                      'note', left(nullif(btrim(p->>'note'), ''), 500), 'at', now()),
      updated_at = now()
  where id = g.id;
  perform private.log_work(p_worker, 'inspect', g.receipt_no);
end;
$$;

-- 번호 조회: 육아용품 기부 → 개인 물품 → 대여 물품·대여 순 (0016에 개인 물품 추가)
create or replace function public.worker_lookup(p_token text, p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text := upper(btrim(p_code));
  v jsonb;
begin
  perform private.require_admin(p_token);
  select jsonb_build_object('kind', 'donation', 'id', d.id, 'receipt_no', d.receipt_no, 'item', it.name, 'item_type', it.code,
           'icon', it.icon, 'needs_check', it.needs_check, 'accept_note', it.accept_note, 'model', d.model, 'made_year', d.made_year,
           'condition', d.condition, 'description', d.description, 'photos', to_jsonb(d.photos), 'delivery', d.delivery,
           'depot', dp.name, 'pickup_time', d.pickup_time, 'status', d.status, 'expires_at', d.expires_at, 'is_demo', d.is_demo,
           'last_inspection', (select to_jsonb(i) - 'donation_id' from public.baby_inspections i where i.donation_id = d.id
                                 order by i.created_at desc limit 1))
    into v
  from public.baby_donations d
  join public.baby_item_types it on it.code = d.item_type
  join public.baby_depots dp on dp.id = d.depot_id
  where d.receipt_no = v_code;
  if v is not null then
    return v;
  end if;

  select jsonb_build_object('kind', 'goods', 'id', g.id, 'receipt_no', g.receipt_no, 'category', g.category, 'item', g.item_name,
           'model', g.model, 'made_year', g.made_year, 'condition', g.condition, 'description', g.description,
           'photos', to_jsonb(g.photos), 'delivery', g.delivery, 'depot', dp.name, 'pickup_time', g.pickup_time,
           'status', case when g.status = 'submitted' and g.expires_at < now() then 'expired' else g.status end,
           'expires_at', g.expires_at, 'inspection', g.inspection, 'is_demo', g.is_demo)
    into v
  from public.personal_goods g
  join public.baby_depots dp on dp.id = g.depot_id
  where g.receipt_no = v_code;
  if v is not null then
    return v;
  end if;

  select jsonb_build_object('kind', 'asset', 'id', a.id, 'asset_no', a.asset_no, 'item', it.name, 'icon', it.icon, 'model', a.model,
           'made_year', a.made_year, 'depot', dp.name, 'status', a.status, 'rental_count', a.rental_count, 'is_demo', a.is_demo,
           'rental', (select jsonb_build_object('rental_no', r.rental_no, 'status', r.status, 'start_date', r.start_date, 'due_date', r.due_date)
                        from public.baby_rentals r where r.asset_id = a.id and r.status in ('reserved', 'rented')
                        order by r.created_at desc limit 1))
    into v
  from public.baby_assets a
  join public.baby_item_types it on it.code = a.item_type
  join public.baby_depots dp on dp.id = a.depot_id
  where a.asset_no = v_code
     or a.id = (select r.asset_id from public.baby_rentals r where r.rental_no = v_code);
  return v;
end;
$$;

-- 오늘 할 일: 육아용품(기부·대여 물품)과 개인 물품을 함께. 화면에서 분류(grp)로 나눠 본다
create or replace function public.worker_today(p_token text, p_worker text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return jsonb_build_object(
    'mine_today', (select count(*) from public.work_logs w where w.worker = p_worker and w.created_at >= private.kst_today_start()),
    'to_receive', coalesce((select jsonb_agg(t.x order by t.x->>'created_at') from (
        select jsonb_build_object('code', d.receipt_no, 'grp', 'baby', 'item', it.name, 'icon', it.icon, 'depot', dp.name,
                 'delivery', d.delivery, 'expires_at', d.expires_at, 'created_at', d.created_at, 'is_demo', d.is_demo) as x
        from public.baby_donations d join public.baby_item_types it on it.code = d.item_type
        join public.baby_depots dp on dp.id = d.depot_id
        where d.status = 'submitted' and d.expires_at > now()
        union all
        select jsonb_build_object('code', g.receipt_no, 'grp', g.category, 'item', g.item_name || coalesce(' · ' || g.model, ''),
                 'icon', null, 'depot', dp.name, 'delivery', g.delivery, 'expires_at', g.expires_at, 'created_at', g.created_at, 'is_demo', g.is_demo)
        from public.personal_goods g join public.baby_depots dp on dp.id = g.depot_id
        where g.status = 'submitted' and g.expires_at > now()) t), '[]'),
    'to_inspect', coalesce((select jsonb_agg(t.x order by t.x->>'updated_at') from (
        select jsonb_build_object('code', d.receipt_no, 'grp', 'baby', 'item', it.name, 'icon', it.icon, 'depot', dp.name,
                 'needs_check', it.needs_check, 'updated_at', d.updated_at, 'is_demo', d.is_demo) as x
        from public.baby_donations d join public.baby_item_types it on it.code = d.item_type
        join public.baby_depots dp on dp.id = d.depot_id
        where d.status in ('received', 'inspecting')
        union all
        select jsonb_build_object('code', g.receipt_no, 'grp', g.category, 'item', g.item_name || coalesce(' · ' || g.model, ''),
                 'icon', null, 'depot', dp.name, 'needs_check', false, 'updated_at', g.updated_at, 'is_demo', g.is_demo)
        from public.personal_goods g join public.baby_depots dp on dp.id = g.depot_id
        where g.status = 'received' or (g.status = 'inspecting' and g.inspection is null)) t), '[]'),
    'to_sanitize', coalesce((select jsonb_agg(jsonb_build_object('code', a.asset_no, 'grp', 'baby', 'item', it.name, 'icon', it.icon,
                      'depot', dp.name, 'is_demo', a.is_demo) order by a.updated_at)
                    from public.baby_assets a join public.baby_item_types it on it.code = a.item_type
                    join public.baby_depots dp on dp.id = a.depot_id where a.status = 'sanitizing'), '[]'),
    'to_handover', coalesce((select jsonb_agg(jsonb_build_object('code', r.rental_no, 'grp', 'baby', 'asset_no', a.asset_no, 'item', it.name,
                      'icon', it.icon, 'depot', dp.name, 'start_date', r.start_date, 'is_demo', r.is_demo) order by r.start_date)
                    from public.baby_rentals r join public.baby_assets a on a.id = r.asset_id
                    join public.baby_item_types it on it.code = a.item_type join public.baby_depots dp on dp.id = a.depot_id
                    where r.status = 'reserved'), '[]'),
    -- 작업자 검수를 마치고 담당자 승인을 기다리는 건 (분류별)
    'awaiting', coalesce((select jsonb_object_agg(b.grp, b.n) from (
        select a.grp, count(*) as n from (
          select 'baby'::text as grp from public.baby_donations where status = 'awaiting_approval'
          union all
          select g.category from public.personal_goods g where g.status = 'inspecting' and g.inspection is not null) a
        group by a.grp) b), '{}'),
    'awaiting_approval', (select count(*) from public.baby_donations where status = 'awaiting_approval')
      + (select count(*) from public.personal_goods where status = 'inspecting' and inspection is not null));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_gather_inbox(text, text, text, text, text, integer, integer)',
    'public.admin_gather_summary(text, text)',
    'public.admin_baby_goods_get(text, uuid)',
    'public.worker_goods_receive(text, text, text)',
    'public.worker_goods_inspect(text, text, text, jsonb)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;

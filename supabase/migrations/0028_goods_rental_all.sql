-- 물품 대여를 육아용품에서 물품 전체로 넓힌다
--   대여 품목(baby_item_types)에 분류(category)를 두고, 의류·도서·공구·캠핑·기타의 대여 품목을 더한다
--   → 기부(접수) → 작업자 검수 → 담당자 승인(대여 물품 편입) → 나눔터 대여 카드 → 대여·반납 흐름이 모든 물품에 같다
--   (표 이름 baby_*는 그대로 두고, 화면에서는 '물품 대여'로 쓴다)
-- 관리자 현황판·대여 관리·리포트, 접수함, 작업자 화면이 분류를 함께 돌려주게 바꾸고, 분류별 시연 데이터를 넣는다(is_demo)

-- ---------- 1) 대여 품목 분류 ----------
alter table public.baby_item_types add column if not exists category text not null default 'baby'
  check (category in ('baby', 'clothes', 'books', 'tools', 'camping', 'other'));

insert into public.baby_item_types (code, name, icon, category, rental_days, extend_days, per_person, needs_check, accept_note, sort) values
  ('SUT', '정장', '👔', 'clothes', 7, 7, 1, false, '드라이클리닝을 마쳤고 얼룩·해짐이 없는 것 (면접·행사용)', 21),
  ('UNI', '교복', '🎽', 'clothes', 90, 90, 1, false, '세탁을 마쳤고 단추·지퍼가 모두 있는 것', 22),
  ('BKS', '아동도서 전집', '📚', 'books', 30, 14, 1, false, '낙서·찢어짐이 없고 권수가 모두 있는 것', 31),
  ('DRL', '전동드릴', '🔩', 'tools', 7, 7, 1, false, '배터리·충전기가 있고 작동이 정상인 것', 41),
  ('LDR', '사다리', '🪜', 'tools', 3, 3, 1, true, '휘거나 금이 가지 않았고 잠금 장치가 정상인 것 (담당자 최종 확인 필수)', 42),
  ('TNT', '텐트', '⛺', 'camping', 7, 7, 1, false, '폴대·팩·플라이가 모두 있고 방수천이 찢어지지 않은 것', 51),
  ('CCH', '캠핑 의자', '🪑', 'camping', 7, 7, 2, false, '접이 장치가 정상이고 천이 찢어지지 않은 것', 52),
  ('ICE', '아이스박스', '🧊', 'camping', 7, 7, 1, false, '뚜껑·배수 마개가 정상이고 냄새가 없는 것', 53),
  ('BGM', '보드게임', '🎲', 'other', 14, 7, 1, false, '구성품이 모두 있는 것', 61),
  ('SEW', '재봉틀', '🧵', 'other', 14, 7, 1, false, '바늘·노루발·전원선이 있고 작동이 정상인 것', 62)
on conflict (code) do update set name = excluded.name, icon = excluded.icon, category = excluded.category;

-- ---------- 2) 나눔터 대여 카드: 분류 이름으로 ----------
create or replace function private.baby_sync_resources()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.resources as t
    (source, external_id, category, class_name, name, address, sido, sigungu, lat, lng, booking_url, provider,
     fee, is_free, open_hours, target, apply_method, contact, description, capacity, status, data_source, verified_at, updated_at)
  select 'local', 'baby-' || d.id || '-' || it.code, 'goods',
         case when it.category = 'baby' then '육아용품 > ' || it.name else '물품 > ' || private.goods_label(it.category) || ' > ' || it.name end,
         '[' || private.goods_label(it.category) || '] ' || it.name || ' 대여 · ' || d.name, d.address, d.sido, d.sigungu, d.lat, d.lng,
         '/share/rent?d=' || d.id || '&t=' || it.code, d.org, it.fee, false, d.open_hours,
         case when it.category = 'baby' then d.sigungu || ' 거주 영유아 가정·임산부' else d.sigungu || ' 주민' end,
         '서로서로에서 대여 신청 → 거점 방문 수령', d.contact,
         '대여 ' || it.rental_days || '일(1회 ' || it.extend_days || '일 연장) · 1인 ' || it.per_person
           || '점 · 주민이 기부한 물품을 검수해 빌려 드려요. 소유 ' || d.owner || ', 관리 ' || d.org || '.',
         c.total, 'approved', '서로서로 모음터 물품 대여 (시연용 가상 데이터)', now(), now()
  from public.baby_depots d
  cross join public.baby_item_types it
  join lateral (
    select count(*) as total from public.baby_assets x
    where x.depot_id = d.id and x.item_type = it.code and x.status <> 'retired'
  ) c on c.total > 0
  on conflict (source, external_id) do update set
    name = excluded.name, class_name = excluded.class_name, address = excluded.address, sido = excluded.sido,
    sigungu = excluded.sigungu, lat = excluded.lat, lng = excluded.lng, booking_url = excluded.booking_url,
    provider = excluded.provider, fee = excluded.fee, open_hours = excluded.open_hours, target = excluded.target,
    apply_method = excluded.apply_method, contact = excluded.contact, description = excluded.description,
    capacity = excluded.capacity, status = 'approved', hidden_reason = null, updated_at = now();

  update public.resources r set status = 'hidden', hidden_reason = '보유 물품 없음', updated_at = now()
  where r.source = 'local' and r.external_id like 'baby-%' and r.status <> 'hidden'
    and not exists (
      select 1 from public.baby_assets x
      where 'baby-' || x.depot_id || '-' || x.item_type = r.external_id and x.status <> 'retired');
end;
$$;

-- ---------- 3) 관리자: 현황판·대여 관리·리포트에 분류 ----------
create or replace function public.admin_baby_overview(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return jsonb_build_object(
    'donations', (select coalesce(jsonb_object_agg(s, n), '{}') from (
        select case when status = 'submitted' and expires_at < now() then 'expired' else status end as s, count(*) as n
        from public.baby_donations group by 1) x),
    'assets', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) as n from public.baby_assets group by 1) x),
    'rentals_active', (select count(*) from public.baby_rentals where status in ('reserved', 'rented')),
    'overdue', (select count(*) from public.baby_rentals where status = 'rented' and due_date < (now() at time zone 'Asia/Seoul')::date),
    'board', coalesce((
      select jsonb_agg(jsonb_build_object('depot_id', d.id, 'depot', d.name, 'item_type', it.code, 'item', it.name, 'icon', it.icon,
               'category', it.category, 'available', c.available, 'total', c.total) order by d.sort, it.sort)
      from public.baby_depots d cross join public.baby_item_types it
      join lateral (select count(*) filter (where a.status = 'available') as available, count(*) filter (where a.status <> 'retired') as total
                    from public.baby_assets a where a.depot_id = d.id and a.item_type = it.code) c on c.total > 0), '[]'),
    'work_today', (select count(*) from public.work_logs where created_at >= private.kst_today_start()));
end;
$$;

create or replace function public.admin_baby_board(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('depot_id', d.id, 'depot', d.name, 'org', d.org, 'address', d.address,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('item_type', it.code, 'item', it.name, 'icon', it.icon, 'category', it.category,
                 'assets', (select jsonb_agg(jsonb_build_object('id', a.id, 'asset_no', a.asset_no, 'model', a.model, 'made_year', a.made_year,
                              'status', a.status, 'rental_count', a.rental_count, 'donated', a.donation_id is not null, 'note', a.note,
                              'rental', (select jsonb_build_object('rental_no', r.rental_no, 'status', r.status, 'start_date', r.start_date,
                                                                   'due_date', r.due_date)
                                         from public.baby_rentals r where r.asset_id = a.id and r.status in ('reserved', 'rented')
                                         order by r.created_at desc limit 1))
                            order by a.asset_no)
                            from public.baby_assets a where a.depot_id = d.id and a.item_type = it.code))
               order by it.sort)
        from public.baby_item_types it
        where exists (select 1 from public.baby_assets a where a.depot_id = d.id and a.item_type = it.code)), '[]'))
      order by d.sort)
    from public.baby_depots d), '[]');
end;
$$;

create or replace function public.admin_baby_rentals(p_token text, p_status text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  perform private.require_admin(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'rental_no', r.rental_no, 'status', r.status, 'asset_no', a.asset_no,
             'item', it.name, 'icon', it.icon, 'category', it.category, 'depot', d.name, 'start_date', r.start_date, 'due_date', r.due_date,
             'extended', r.extended, 'damaged', r.damaged, 'returned_at', r.returned_at,
             'overdue', r.status = 'rented' and r.due_date < v_today,
             'renter', left(p.name, 1) || repeat('*', greatest(char_length(p.name) - 1, 1)), 'phone', private.mask_phone(p.phone))
           order by case r.status when 'reserved' then 0 when 'rented' then 1 else 2 end, r.due_date)
    from public.baby_rentals r
    join public.baby_assets a on a.id = r.asset_id
    join public.baby_item_types it on it.code = a.item_type
    join public.baby_depots d on d.id = a.depot_id
    join private.persons p on p.id = r.person_id
    where p_status is null or r.status = p_status
       or (p_status = 'overdue' and r.status = 'rented' and r.due_date < v_today)), '[]');
end;
$$;

create or replace function public.admin_baby_report(p_token text, p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 365));
begin
  perform private.require_admin(p_token);
  return jsonb_build_object(
    'demand', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.unmet desc, x.total desc) from (
        select coalesce(it.name, l.item_word, '(품목 미상)') as item,
               coalesce(it.category, private.goods_sub('goods', l.item_word, null), 'other') as category,
               coalesce(l.area, '지역 미지정') as area,
               count(*) as total, count(*) filter (where not l.matched or coalesce(l.available, 0) = 0) as unmet,
               count(*) filter (where not l.matched) as not_held
        from public.baby_demand_logs l left join public.baby_item_types it on it.code = l.item_type
        where l.created_at > v_since group by 1, 2, 3) x), '[]'),
    'demand_questions', coalesce((
      select jsonb_agg(jsonb_build_object('question', l.question, 'matched', l.matched, 'available', l.available, 'at', l.created_at,
                       'category', coalesce(it.category, private.goods_sub('goods', l.item_word, null), 'other'))
                       order by l.created_at desc)
      from (select * from public.baby_demand_logs where created_at > v_since and (not matched or coalesce(available, 0) = 0)
            order by created_at desc limit 30) l
      left join public.baby_item_types it on it.code = l.item_type), '[]'),
    'work', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.worker, x.task) from (
        select w.worker, w.task, count(*) as n from public.work_logs w where w.created_at > v_since group by 1, 2) x), '[]'),
    'work_daily', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.day) from (
        select (w.created_at at time zone 'Asia/Seoul')::date as day, count(*) as n
        from public.work_logs w where w.created_at > v_since group by 1) x), '[]'),
    'donations', (select jsonb_build_object(
        'total', count(*), 'passed', count(*) filter (where status = 'passed'), 'rejected', count(*) filter (where status = 'rejected'),
        'in_progress', count(*) filter (where status in ('submitted', 'received', 'inspecting', 'awaiting_approval')))
      from public.baby_donations where created_at > v_since),
    'donations_by_category', coalesce((
      select jsonb_object_agg(category, n) from (
        select it.category, count(*) as n from public.baby_donations d join public.baby_item_types it on it.code = d.item_type
        where d.created_at > v_since group by 1) x), '{}'),
    'top_assets', coalesce((
      select jsonb_agg(jsonb_build_object('asset_no', a.asset_no, 'item', it.name, 'category', it.category, 'depot', d.name,
                                          'rental_count', a.rental_count, 'donated', a.donation_id is not null) order by a.rental_count desc)
      from (select * from public.baby_assets where status <> 'retired' order by rental_count desc limit 20) a
      join public.baby_item_types it on it.code = a.item_type join public.baby_depots d on d.id = a.depot_id), '[]'));
end;
$$;

-- ---------- 4) 접수함·작업자: 기부의 소분류는 대여 품목의 분류 ----------
create or replace function private.gather_items()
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
  select 'donation', d.id, d.receipt_no, 'goods', it.category, d.item_type, it.name || coalesce(' · ' || d.model, ''),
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

-- ---------- 작업자 ----------
-- 번호 조회 (0021에 대여 품목 분류 추가)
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
           'icon', it.icon, 'category', it.category, 'needs_check', it.needs_check, 'accept_note', it.accept_note, 'model', d.model, 'made_year', d.made_year,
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

-- 오늘 할 일: 기부·대여 물품의 분류(grp)는 대여 품목의 분류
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
        select jsonb_build_object('code', d.receipt_no, 'grp', it.category, 'item', it.name, 'icon', it.icon, 'depot', dp.name,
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
        select jsonb_build_object('code', d.receipt_no, 'grp', it.category, 'item', it.name, 'icon', it.icon, 'depot', dp.name,
                 'needs_check', it.needs_check, 'updated_at', d.updated_at, 'is_demo', d.is_demo) as x
        from public.baby_donations d join public.baby_item_types it on it.code = d.item_type
        join public.baby_depots dp on dp.id = d.depot_id
        where d.status in ('received', 'inspecting')
        union all
        select jsonb_build_object('code', g.receipt_no, 'grp', g.category, 'item', g.item_name || coalesce(' · ' || g.model, ''),
                 'icon', null, 'depot', dp.name, 'needs_check', false, 'updated_at', g.updated_at, 'is_demo', g.is_demo)
        from public.personal_goods g join public.baby_depots dp on dp.id = g.depot_id
        where g.status = 'received' or (g.status = 'inspecting' and g.inspection is null)) t), '[]'),
    'to_sanitize', coalesce((select jsonb_agg(jsonb_build_object('code', a.asset_no, 'grp', it.category, 'item', it.name, 'icon', it.icon,
                      'depot', dp.name, 'is_demo', a.is_demo) order by a.updated_at)
                    from public.baby_assets a join public.baby_item_types it on it.code = a.item_type
                    join public.baby_depots dp on dp.id = a.depot_id where a.status = 'sanitizing'), '[]'),
    'to_handover', coalesce((select jsonb_agg(jsonb_build_object('code', r.rental_no, 'grp', it.category, 'asset_no', a.asset_no, 'item', it.name,
                      'icon', it.icon, 'depot', dp.name, 'start_date', r.start_date, 'is_demo', r.is_demo) order by r.start_date)
                    from public.baby_rentals r join public.baby_assets a on a.id = r.asset_id
                    join public.baby_item_types it on it.code = a.item_type join public.baby_depots dp on dp.id = a.depot_id
                    where r.status = 'reserved'), '[]'),
    -- 작업자 검수를 마치고 담당자 승인을 기다리는 건 (분류별)
    'awaiting', coalesce((select jsonb_object_agg(b.grp, b.n) from (
        select a.grp, count(*) as n from (
          select it.category as grp from public.baby_donations d join public.baby_item_types it on it.code = d.item_type where d.status = 'awaiting_approval'
          union all
          select g.category from public.personal_goods g where g.status = 'inspecting' and g.inspection is not null) a
        group by a.grp) b), '{}'),
    'awaiting_approval', (select count(*) from public.baby_donations where status = 'awaiting_approval')
      + (select count(*) from public.personal_goods where status = 'inspecting' and inspection is not null));
end;
$$;


-- ---------- 5) 시연 데이터: 의류·도서·공구·캠핑·기타 대여 (광진구, is_demo) ----------
-- 육아용품(0017)과 같은 규칙: 거점 가칭 · 인물 가명 · 연락처 가짜 번호

insert into private.persons (id, name, phone, address, consents, is_demo) values
  ('10000000-0000-4000-8000-000000000201', '문하랑', '010-0000-3201', null, '{"privacy": true, "eligibility": true}', true),
  ('10000000-0000-4000-8000-000000000202', '서은호', '010-0000-3202', null, '{"privacy": true, "eligibility": true}', true),
  ('10000000-0000-4000-8000-000000000203', '권다솜', '010-0000-3203', null, '{"privacy": true, "eligibility": true}', true),
  ('10000000-0000-4000-8000-000000000204', '남지후', '010-0000-3204', null, '{"privacy": true, "eligibility": true}', true),
  ('10000000-0000-4000-8000-000000000205', '오세린', '010-0000-3205', null, '{"privacy": true, "eligibility": true}', true),
  ('10000000-0000-4000-8000-000000000206', '유한결', '010-0000-3206', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000207', '진소율', '010-0000-3207', '서울특별시 광진구 구의동 (가상 주소)', '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000208', '차이안', '010-0000-3208', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000209', '편도하', '010-0000-3209', null, '{"privacy": true}', true)
on conflict (id) do nothing;

-- 기부 (분류별 단계: 반입 대기 · 접수 · 승인 대기 · 등록완료 · 불합격)
insert into public.baby_donations (id, receipt_no, person_id, item_type, model, made_year, condition, description, delivery, depot_id,
                                   pickup_time, status, expires_at, reject_kind, reject_reason, created_at, updated_at, is_demo) values
  ('20000000-0000-4000-8000-000000000101', 'DT2N8K4', '10000000-0000-4000-8000-000000000206', 'TNT', '원터치 텐트 3인용', 2023, '상',
   '두 번 썼고 폴대 이상 없어요.', 'dropoff', 'JY', null, 'submitted', now() + interval '12 days', null, null, now() - interval '2 days', now() - interval '2 days', true),
  ('20000000-0000-4000-8000-000000000102', 'DD4R1L6', '10000000-0000-4000-8000-000000000207', 'DRL', '충전 해머드릴 18V', 2022, '상',
   '배터리 2개 포함, 방문 수거 부탁드려요.', 'pickup', 'GU', '평일 오후 2~5시', 'received', now() + interval '10 days', null, null, now() - interval '4 days', now() - interval '1 day', true),
  ('20000000-0000-4000-8000-000000000103', 'DS7U3P2', '10000000-0000-4000-8000-000000000208', 'SUT', '여성 면접 정장 55 블랙', 2024, '상',
   '면접 한 번 입고 드라이클리닝했어요.', 'dropoff', 'JY', null, 'awaiting_approval', now() + interval '6 days', null, null, now() - interval '7 days', now() - interval '4 hours', true),
  ('20000000-0000-4000-8000-000000000104', 'DB5K9A3', '10000000-0000-4000-8000-000000000206', 'BKS', '자연관찰 전집 60권', 2021, '상',
   '케이스 포함, 낙서 없어요.', 'dropoff', 'GU', null, 'passed', now() - interval '50 days', null, null, now() - interval '64 days', now() - interval '58 days', true),
  ('20000000-0000-4000-8000-000000000105', 'DU1E6C8', '10000000-0000-4000-8000-000000000209', 'UNI', '중학교 동복 (학교 미상)', 2018, '하',
   '오래 입어서 해진 곳이 있어요.', 'dropoff', 'JG', null, 'rejected', now() - interval '12 days', 'other', '해짐이 심해 대여 물품으로 쓰기 어려워요. 반환해 드릴게요.',
   now() - interval '22 days', now() - interval '16 days', true)
on conflict (id) do nothing;

insert into public.baby_inspections (donation_id, worker, checklist, recall, result, fail_kind, note, sanitized, approved_by, approved_at, created_at)
select v.donation_id::uuid, v.worker, v.checklist::jsonb, '[]'::jsonb, v.result, v.fail_kind, v.note, v.sanitized, v.approved_by, v.approved_at, v.created_at
from (values
  ('20000000-0000-4000-8000-000000000103', 'worker02', '{"parts": true, "working": true, "clean": true, "washed": true}', 'pass', null, '단추·안감 이상 없음', true, null, null::timestamptz, now() - interval '4 hours'),
  ('20000000-0000-4000-8000-000000000104', 'worker01', '{"parts": true, "working": true, "clean": true, "washed": true}', 'pass', null, '60권 모두 확인', true, 'admin', now() - interval '58 days', now() - interval '59 days'),
  ('20000000-0000-4000-8000-000000000105', 'worker03', '{"parts": true, "working": false, "clean": false, "washed": false}', 'fail', 'other', '팔꿈치·무릎 해짐', false, 'admin', now() - interval '16 days', now() - interval '17 days')
) as v(donation_id, worker, checklist, result, fail_kind, note, sanitized, approved_by, approved_at, created_at)
where not exists (select 1 from public.baby_inspections i where i.donation_id = v.donation_id::uuid);

-- 대여 물품 (거점이 보유, 실물 1개 = 1줄)
insert into public.baby_assets (id, asset_no, item_type, model, made_year, depot_id, owner, manager, status, rental_count, donation_id, created_at, is_demo) values
  ('30000000-0000-4000-8000-000000000101', 'JY-SUT-001', 'SUT', '남성 면접 정장 100 네이비', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 5, null, now() - interval '200 days', true),
  ('30000000-0000-4000-8000-000000000102', 'JY-SUT-002', 'SUT', '여성 면접 정장 66 블랙', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 3, null, now() - interval '160 days', true),
  ('30000000-0000-4000-8000-000000000103', 'GU-SUT-001', 'SUT', '남성 면접 정장 105 차콜', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 2, null, now() - interval '120 days', true),
  ('30000000-0000-4000-8000-000000000104', 'JY-UNI-001', 'UNI', '자양중 동복 상하의 165', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 1, null, now() - interval '90 days', true),
  ('30000000-0000-4000-8000-000000000105', 'GU-BKS-001', 'BKS', '자연관찰 전집 60권', 2021, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 4, '20000000-0000-4000-8000-000000000104', now() - interval '58 days', true),
  ('30000000-0000-4000-8000-000000000106', 'GU-BKS-002', 'BKS', '창작 그림책 전집 40권', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 3, null, now() - interval '140 days', true),
  ('30000000-0000-4000-8000-000000000107', 'JG-BKS-001', 'BKS', '세계 명작 동화 전집 30권', 2020, 'JG', '서울특별시 광진구', '중곡동 주민센터(가칭)', 'available', 2, null, now() - interval '100 days', true),
  ('30000000-0000-4000-8000-000000000108', 'GU-DRL-001', 'DRL', '충전 드릴 12V', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 7, null, now() - interval '220 days', true),
  ('30000000-0000-4000-8000-000000000109', 'JY-DRL-001', 'DRL', '충전 임팩트 드라이버 18V', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 4, null, now() - interval '150 days', true),
  ('30000000-0000-4000-8000-000000000110', 'JG-DRL-001', 'DRL', '유선 전동드릴 500W', 2021, 'JG', '서울특별시 광진구', '중곡동 주민센터(가칭)', 'available', 2, null, now() - interval '180 days', true),
  ('30000000-0000-4000-8000-000000000111', 'GU-LDR-001', 'LDR', '3단 접이식 알루미늄 사다리', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'inspecting', 6, null, now() - interval '210 days', true),
  ('30000000-0000-4000-8000-000000000112', 'GU-TNT-001', 'TNT', '4인용 돔 텐트', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 3, null, now() - interval '130 days', true),
  ('30000000-0000-4000-8000-000000000113', 'GU-TNT-002', 'TNT', '거실형 텐트 5인용', 2023, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 2, null, now() - interval '90 days', true),
  ('30000000-0000-4000-8000-000000000114', 'JY-TNT-001', 'TNT', '원터치 텐트 2인용', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'reserved', 1, null, now() - interval '60 days', true),
  ('30000000-0000-4000-8000-000000000115', 'JY-CCH-001', 'CCH', '접이식 캠핑 의자', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 2, null, now() - interval '80 days', true),
  ('30000000-0000-4000-8000-000000000116', 'JY-CCH-002', 'CCH', '릴렉스 캠핑 체어', 2022, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 1, null, now() - interval '70 days', true),
  ('30000000-0000-4000-8000-000000000117', 'JY-ICE-001', 'ICE', '바퀴형 아이스박스 45L', 2021, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'sanitizing', 5, null, now() - interval '240 days', true),
  ('30000000-0000-4000-8000-000000000118', 'JY-BGM-001', 'BGM', '가족 보드게임 4종', 2021, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 3, null, now() - interval '110 days', true),
  ('30000000-0000-4000-8000-000000000119', 'JG-BGM-001', 'BGM', '전략 보드게임 3종', 2022, 'JG', '서울특별시 광진구', '중곡동 주민센터(가칭)', 'rented', 2, null, now() - interval '95 days', true),
  ('30000000-0000-4000-8000-000000000120', 'GU-SEW-001', 'SEW', '가정용 재봉틀 (발판 포함)', 2019, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 4, null, now() - interval '190 days', true)
on conflict (id) do nothing;

update public.baby_donations set asset_id = '30000000-0000-4000-8000-000000000105'
where id = '20000000-0000-4000-8000-000000000104' and asset_id is null;

-- 대여 (예약·대여중은 물품 상태와 맞춤, 반납 기록 포함)
insert into public.baby_rentals (rental_no, person_id, asset_id, status, start_date, due_date, picked_up_at, returned_at, created_at, is_demo) values
  ('RS1T2U3', '10000000-0000-4000-8000-000000000201', '30000000-0000-4000-8000-000000000102', 'rented', current_date - 3, current_date + 4, now() - interval '3 days', null, now() - interval '4 days', true),
  ('RU4V5W6', '10000000-0000-4000-8000-000000000202', '30000000-0000-4000-8000-000000000104', 'rented', current_date - 40, current_date + 50, now() - interval '40 days', null, now() - interval '41 days', true),
  ('RB7X8Y9', '10000000-0000-4000-8000-000000000203', '30000000-0000-4000-8000-000000000106', 'rented', current_date - 12, current_date + 18, now() - interval '12 days', null, now() - interval '13 days', true),
  ('RD2A3B4', '10000000-0000-4000-8000-000000000204', '30000000-0000-4000-8000-000000000108', 'rented', current_date - 10, current_date - 3, now() - interval '10 days', null, now() - interval '11 days', true),
  ('RT5C6D7', '10000000-0000-4000-8000-000000000205', '30000000-0000-4000-8000-000000000113', 'rented', current_date - 2, current_date + 5, now() - interval '2 days', null, now() - interval '3 days', true),
  ('RT8E9F1', '10000000-0000-4000-8000-000000000201', '30000000-0000-4000-8000-000000000114', 'reserved', current_date + 2, current_date + 9, null, null, now() - interval '1 day', true),
  ('RG2H3J4', '10000000-0000-4000-8000-000000000203', '30000000-0000-4000-8000-000000000119', 'rented', current_date - 5, current_date + 9, now() - interval '5 days', null, now() - interval '6 days', true),
  ('RS5K6L7', '10000000-0000-4000-8000-000000000204', '30000000-0000-4000-8000-000000000101', 'returned', current_date - 20, current_date - 13, now() - interval '20 days', now() - interval '14 days', now() - interval '21 days', true),
  ('RI8M9N1', '10000000-0000-4000-8000-000000000205', '30000000-0000-4000-8000-000000000117', 'returned', current_date - 9, current_date - 2, now() - interval '9 days', now() - interval '1 day', now() - interval '10 days', true),
  ('RT2P3Q4', '10000000-0000-4000-8000-000000000202', '30000000-0000-4000-8000-000000000112', 'returned', current_date - 30, current_date - 23, now() - interval '30 days', now() - interval '24 days', now() - interval '31 days', true)
on conflict (rental_no) do nothing;

-- 찾았지만 없었던 수요 (분류별)
insert into public.baby_demand_logs (question, item_type, item_word, area, matched, available, created_at, is_demo)
select v.question, v.item_type, v.item_word, '광진구', v.matched, v.available, now() - make_interval(days => v.d), true
from (values
  ('광진구 텐트 빌릴 곳', 'TNT', '텐트', true, 1, 1),
  ('이번 주말 캠핑 버너 빌릴 수 있어?', null, '캠핑 버너', false, null::integer, 2),
  ('타프 대여하는 곳', null, '타프', false, null, 4),
  ('면접 정장 대여', 'SUT', '정장', true, 2, 1),
  ('여성 정장 66 빌리기', 'SUT', '정장', true, 0, 3),
  ('광진구 한복 대여', null, '한복', false, null, 5),
  ('전동드릴 하루만 빌리기', 'DRL', '전동드릴', true, 2, 2),
  ('고압 세척기 대여', null, '고압 세척기', false, null, 6),
  ('사다리 빌릴 곳', 'LDR', '사다리', true, 0, 3),
  ('아이 전집 빌려 보고 싶어요', 'BKS', '아동도서 전집', true, 2, 4),
  ('보드게임 빌리기', 'BGM', '보드게임', true, 1, 7),
  ('빔프로젝터 대여', null, '빔프로젝터', false, null, 8)
) as v(question, item_type, item_word, matched, available, d)
where not exists (select 1 from public.baby_demand_logs l where l.question = v.question and l.is_demo);

-- 작업 실적 (최근 2주)
insert into public.work_logs (worker, task, target, created_at, is_demo)
select w, t, a, now() - make_interval(days => d, hours => h), true
from (values ('worker01', 'GU-DRL-001'), ('worker02', 'JY-SUT-001'), ('worker03', 'JY-ICE-001'), ('worker01', 'GU-TNT-001'), ('worker02', 'JY-BGM-001')) as ws(w, a)
cross join generate_series(1, 10) as d
cross join lateral (values ('sanitize', 10), ('return_check', 12), ('handover', 15)) as tk(t, h)
where (hashtext(w || a || d::text || t) & 2147483647) % 100 < 35;

-- 나눔터 대여 카드 다시 맞추기 (새 분류 이름 · 새 대여 물품)
select private.baby_sync_resources();
update public.resources set is_demo = true where source = 'local' and external_id like 'baby-%' and not is_demo;

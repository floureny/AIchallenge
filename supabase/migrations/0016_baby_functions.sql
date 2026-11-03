-- 육아용품 모음터 함수
--  공개: 대여 현황·품목 찾기, 기부 신청·조회, 대여 신청·조회 (기부·대여 신청은 서버만 아는 submit_token)
--  작업자(worker_*)·담당자(admin_baby_*): 서버만 아는 admin_token. 작업자 함수는 개인정보를 돌려주지 않는다.

-- ---------- 공통 ----------

create or replace function private.mask_phone(p text)
returns text language sql immutable as $$
  select regexp_replace(coalesce(p, ''), '^(\d{3})-?(\d{3,4})-?(\d{4})$', '\1-****-\3');
$$;

create or replace function private.log_work(p_worker text, p_task text, p_target text)
returns void language sql security definer set search_path = '' as $$
  insert into public.work_logs (worker, task, target) values (p_worker, p_task, p_target);
$$;

create or replace function private.baby_notice(p_person uuid, p_donation uuid, p_rental uuid, p_message text)
returns void language sql security definer set search_path = '' as $$
  insert into public.baby_notices (person_id, donation_id, rental_id, message) values (p_person, p_donation, p_rental, p_message);
$$;

revoke all on function private.mask_phone(text) from public;
revoke all on function private.log_work(text, text, text) from public;
revoke all on function private.baby_notice(uuid, uuid, uuid, text) from public;

-- ---------- 나눔터·AI 검색 연결: 거점 × 품목마다 resources 1줄 ----------
-- 보유 물품(폐기 제외)이 있는 거점×품목만 표출하고, 하나도 없게 되면 숨긴다 (검색에 안 나오게)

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
  select 'local', 'baby-' || d.id || '-' || it.code, 'goods', '육아용품 > ' || it.name,
         '[육아용품] ' || it.name || ' 대여 · ' || d.name, d.address, d.sido, d.sigungu, d.lat, d.lng,
         '/share/rent?d=' || d.id || '&t=' || it.code, d.org, it.fee, false, d.open_hours,
         d.sigungu || ' 거주 영유아 가정·임산부', '서로서로에서 대여 신청 → 거점 방문 수령', d.contact,
         '대여 ' || it.rental_days || '일(1회 ' || it.extend_days || '일 연장) · 1인 ' || it.per_person
           || '점 · 주민이 기부한 물품을 검수·소독해 빌려 드려요. 소유 ' || d.owner || ', 관리 ' || d.org || '.',
         c.total, 'approved', '서로 육아용품 모음터 (시연용 가상 데이터)', now(), now()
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

create or replace function private.baby_assets_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.baby_sync_resources();
  return null;
end;
$$;

create trigger baby_assets_sync
  after insert or update or delete on public.baby_assets
  for each statement execute function private.baby_assets_changed();

revoke all on function private.baby_sync_resources() from public;
revoke all on function private.baby_assets_changed() from public;

-- ---------- 공개: 대여 현황 ----------

-- 카드의 '대여 현황' 칸: 자원(거점×품목)별 대여 가능 / 보유, 다음 반납 예정일
create or replace function public.baby_stock(p_ids uuid[])
returns table (resource_id uuid, depot_id text, item_type text, available integer, total integer, in_use integer,
               preparing integer, next_due date, rental_days integer)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, d.id, it.code,
         count(a.id) filter (where a.status = 'available')::integer,
         count(a.id) filter (where a.status <> 'retired')::integer,
         count(a.id) filter (where a.status in ('reserved', 'rented'))::integer,
         count(a.id) filter (where a.status in ('inspecting', 'sanitizing'))::integer,
         (select min(rt.due_date) from public.baby_rentals rt join public.baby_assets a2 on a2.id = rt.asset_id
           where a2.depot_id = d.id and a2.item_type = it.code and rt.status in ('reserved', 'rented')),
         it.rental_days
  from public.resources r
  join public.baby_depots d on true
  join public.baby_item_types it on r.external_id = 'baby-' || d.id || '-' || it.code
  left join public.baby_assets a on a.depot_id = d.id and a.item_type = it.code
  where r.id = any(p_ids)
  group by r.id, d.id, it.code, it.rental_days;
$$;

-- AI 검색: 품목(이름 또는 코드)과 구로 보유 거점 찾기. 보유하지 않은 품목이면 빈 결과
create or replace function public.baby_find(p_item text, p_sigungu text default null)
returns table (resource_id uuid, depot_id text, depot_name text, depot_address text, open_hours text, item_type text,
               item_name text, available integer, total integer, next_due date, rental_days integer, fee text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, d.id, d.name, d.address, d.open_hours, it.code, it.name,
         count(a.id) filter (where a.status = 'available')::integer,
         count(a.id) filter (where a.status <> 'retired')::integer,
         (select min(rt.due_date) from public.baby_rentals rt join public.baby_assets a2 on a2.id = rt.asset_id
           where a2.depot_id = d.id and a2.item_type = it.code and rt.status in ('reserved', 'rented')),
         it.rental_days, it.fee
  from public.baby_item_types it
  join public.baby_depots d on (p_sigungu is null or d.sigungu = p_sigungu)
  join public.resources r on r.source = 'local' and r.external_id = 'baby-' || d.id || '-' || it.code and r.status = 'approved'
  join public.baby_assets a on a.depot_id = d.id and a.item_type = it.code and a.status <> 'retired'
  where it.code = upper(btrim(p_item)) or it.name = btrim(p_item) or btrim(p_item) like '%' || it.name || '%'
     or it.name like '%' || btrim(p_item) || '%'
  group by r.id, d.id, d.name, d.address, d.open_hours, it.code, it.name, it.rental_days, it.fee, d.sort
  order by count(a.id) filter (where a.status = 'available') desc, d.sort;
$$;

revoke all on function public.baby_stock(uuid[]) from public;
revoke all on function public.baby_find(text, text) from public;
grant execute on function public.baby_stock(uuid[]) to anon, authenticated;
grant execute on function public.baby_find(text, text) to anon, authenticated;

-- ---------- 공개: 기부 신청·조회 ----------

create or replace function public.submit_baby_donation(p_token text, p jsonb, p_ip_hash text, p_jti text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid;
  v_id uuid;
  v_receipt text;
  v_type public.baby_item_types;
  v_depot public.baby_depots;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if p_ip_hash is null or p_jti is null then
    raise exception 'invalid request';
  end if;
  if (select count(*) from public.baby_donations where ip_hash = p_ip_hash and created_at >= private.kst_today_start()) >= 10 then
    raise exception 'RATE_LIMIT';
  end if;

  if coalesce(p->>'verified', '') <> 'true' then
    raise exception '본인인증(시연용 가상 인증)을 먼저 해 주세요.';
  end if;
  if char_length(btrim(coalesce(p->>'name', ''))) not between 2 and 20 then
    raise exception '이름을 입력해 주세요.';
  end if;
  if coalesce(p->>'phone', '') !~ '^01[0-9]-?[0-9]{3,4}-?[0-9]{4}$' then
    raise exception '휴대폰 번호를 정확히 입력해 주세요.';
  end if;
  select * into v_type from public.baby_item_types where code = p->>'item_type';
  if v_type.code is null then
    raise exception '기부할 품목을 골라 주세요.';
  end if;
  if coalesce(p->>'condition', '') not in ('상', '중', '하') then
    raise exception '물품 상태를 골라 주세요.';
  end if;
  if coalesce(p->>'made_year', '') <> '' and (p->>'made_year') !~ '^\d{4}$' then
    raise exception '제조연도는 네 자리 숫자로 입력해 주세요.';
  end if;
  select * into v_depot from public.baby_depots where id = p->>'depot_id';
  if v_depot.id is null then
    raise exception '반입·수거 거점을 골라 주세요.';
  end if;
  if coalesce(p->>'delivery', '') not in ('dropoff', 'pickup') then
    raise exception '전달 방식을 골라 주세요.';
  end if;
  if p->>'delivery' = 'pickup' and char_length(btrim(coalesce(p->>'address', ''))) < 5 then
    raise exception '방문 수거 주소를 입력해 주세요.';
  end if;
  if char_length(coalesce(p->>'description', '')) > 1000 then
    raise exception '설명은 1000자 이내로 입력해 주세요.';
  end if;
  if coalesce(p->'consents'->>'privacy', '') <> 'true' then
    raise exception '개인정보 수집·이용에 동의해 주세요.';
  end if;

  insert into private.persons (name, phone, address, consents)
  values (btrim(p->>'name'), p->>'phone', case when p->>'delivery' = 'pickup' then left(btrim(p->>'address'), 200) end,
          coalesce(p->'consents', '{}'))
  returning id into v_person;

  insert into public.baby_donations
    (person_id, item_type, model, made_year, condition, description, photos, delivery, depot_id, pickup_time, ip_hash, captcha_jti)
  values
    (v_person, v_type.code, left(nullif(btrim(p->>'model'), ''), 100), nullif(p->>'made_year', '')::integer, p->>'condition',
     nullif(btrim(p->>'description'), ''), private.valid_photos(p->'photos', 'submissions'), p->>'delivery', v_depot.id,
     case when p->>'delivery' = 'pickup' then left(nullif(btrim(p->>'pickup_time'), ''), 100) end, p_ip_hash, p_jti)
  returning id, receipt_no into v_id, v_receipt;

  perform private.baby_notice(v_person, v_id, null,
    case when p->>'delivery' = 'pickup'
      then '기부 의사가 접수됐어요. ' || v_depot.name || '에서 수거 일정을 잡아 연락드려요.'
      else '기부 의사가 접수됐어요. 14일 안에 ' || v_depot.name || '로 가져다주시면 검수·소독 후 대여 물품으로 등록돼요.' end);
  return v_receipt;
end;
$$;

create or replace function public.baby_donation_status(p_receipt_no text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'receipt_no', d.receipt_no, 'item', it.name, 'icon', it.icon, 'model', d.model, 'condition', d.condition,
    'depot', dp.name, 'depot_address', dp.address, 'depot_hours', dp.open_hours, 'delivery', d.delivery,
    'status', case when d.status = 'submitted' and d.expires_at < now() then 'expired' else d.status end,
    'created_at', d.created_at, 'expires_at', d.expires_at, 'reject_kind', d.reject_kind, 'reject_reason', d.reject_reason,
    'asset_no', a.asset_no, 'rental_count', a.rental_count, 'asset_status', a.status,
    'notices', coalesce((select jsonb_agg(jsonb_build_object('message', n.message, 'at', n.created_at) order by n.created_at desc)
                         from public.baby_notices n where n.donation_id = d.id), '[]'))
  from public.baby_donations d
  join public.baby_item_types it on it.code = d.item_type
  join public.baby_depots dp on dp.id = d.depot_id
  left join public.baby_assets a on a.id = d.asset_id
  where d.receipt_no = upper(btrim(p_receipt_no));
$$;

-- ---------- 공개: 대여 신청·조회 ----------

create or replace function public.request_baby_rental(p_token text, p jsonb, p_ip_hash text, p_jti text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid;
  v_type public.baby_item_types;
  v_depot public.baby_depots;
  v_asset public.baby_assets;
  v_start date;
  v_rental public.baby_rentals;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if p_ip_hash is null or p_jti is null then
    raise exception 'invalid request';
  end if;
  if (select count(*) from public.baby_rentals where ip_hash = p_ip_hash and created_at >= private.kst_today_start()) >= 5 then
    raise exception 'RATE_LIMIT';
  end if;

  if coalesce(p->>'verified', '') <> 'true' then
    raise exception '본인인증(시연용 가상 인증)을 먼저 해 주세요.';
  end if;
  if char_length(btrim(coalesce(p->>'name', ''))) not between 2 and 20 then
    raise exception '이름을 입력해 주세요.';
  end if;
  if coalesce(p->>'phone', '') !~ '^01[0-9]-?[0-9]{3,4}-?[0-9]{4}$' then
    raise exception '휴대폰 번호를 정확히 입력해 주세요.';
  end if;
  if coalesce(p->'consents'->>'privacy', '') <> 'true' then
    raise exception '개인정보 수집·이용에 동의해 주세요.';
  end if;
  if coalesce(p->'consents'->>'eligibility', '') <> 'true' then
    raise exception '대여 자격 확인(행정정보 공동이용)에 동의해 주세요.';
  end if;
  select * into v_type from public.baby_item_types where code = p->>'item_type';
  select * into v_depot from public.baby_depots where id = p->>'depot_id';
  if v_type.code is null or v_depot.id is null then
    raise exception '빌릴 품목과 거점을 확인해 주세요.';
  end if;
  if coalesce(p->>'start_date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception '수령 희망일을 골라 주세요.';
  end if;
  v_start := (p->>'start_date')::date;
  if v_start < v_today or v_start > v_today + 30 then
    raise exception '수령 희망일은 오늘부터 30일 안에서 골라 주세요.';
  end if;

  select * into v_asset from public.baby_assets
  where depot_id = v_depot.id and item_type = v_type.code and status = 'available'
  order by rental_count, asset_no
  limit 1
  for update skip locked;
  if v_asset.id is null then
    raise exception '지금 대여 가능한 물품이 없어요. 반납 예정일 이후 다시 확인해 주세요.';
  end if;

  insert into private.persons (name, phone, consents)
  values (btrim(p->>'name'), p->>'phone', coalesce(p->'consents', '{}'))
  returning id into v_person;

  insert into public.baby_rentals (person_id, asset_id, start_date, due_date, ip_hash, captcha_jti)
  values (v_person, v_asset.id, v_start, v_start + v_type.rental_days, p_ip_hash, p_jti)
  returning * into v_rental;
  update public.baby_assets set status = 'reserved', updated_at = now() where id = v_asset.id;
  perform private.baby_notice(v_person, null, v_rental.id,
    v_type.name || ' 대여 예약이 됐어요. ' || to_char(v_start, 'MM/DD') || '에 ' || v_depot.name || '에서 받아 가세요.');

  return jsonb_build_object('rental_no', v_rental.rental_no, 'asset_no', v_asset.asset_no, 'item', v_type.name,
    'depot', v_depot.name, 'depot_address', v_depot.address, 'open_hours', v_depot.open_hours, 'contact', v_depot.contact,
    'start_date', v_rental.start_date, 'due_date', v_rental.due_date, 'extend_days', v_type.extend_days);
end;
$$;

create or replace function public.baby_rental_status(p_rental_no text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('rental_no', r.rental_no, 'status', r.status, 'item', it.name, 'icon', it.icon, 'asset_no', a.asset_no,
    'depot', d.name, 'depot_address', d.address, 'open_hours', d.open_hours, 'start_date', r.start_date, 'due_date', r.due_date,
    'extended', r.extended,
    'notices', coalesce((select jsonb_agg(jsonb_build_object('message', n.message, 'at', n.created_at) order by n.created_at desc)
                         from public.baby_notices n where n.rental_id = r.id), '[]'))
  from public.baby_rentals r
  join public.baby_assets a on a.id = r.asset_id
  join public.baby_item_types it on it.code = a.item_type
  join public.baby_depots d on d.id = a.depot_id
  where r.rental_no = upper(btrim(p_rental_no));
$$;

revoke all on function public.submit_baby_donation(text, jsonb, text, text) from public;
revoke all on function public.baby_donation_status(text) from public;
revoke all on function public.request_baby_rental(text, jsonb, text, text) from public;
revoke all on function public.baby_rental_status(text) from public;
grant execute on function public.submit_baby_donation(text, jsonb, text, text) to anon, authenticated;
grant execute on function public.baby_donation_status(text) to anon, authenticated;
grant execute on function public.request_baby_rental(text, jsonb, text, text) to anon, authenticated;
grant execute on function public.baby_rental_status(text) to anon, authenticated;

-- ---------- 현장 작업자 (개인정보 없음) ----------

-- 접수번호(D…)·물품번호(GU-STR-001)·대여번호(R…) 중 무엇이든 넣으면 해당 정보를 돌려준다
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
           'depot', dp.name, 'pickup_time', d.pickup_time, 'status', d.status, 'expires_at', d.expires_at,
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

  select jsonb_build_object('kind', 'asset', 'id', a.id, 'asset_no', a.asset_no, 'item', it.name, 'icon', it.icon, 'model', a.model,
           'made_year', a.made_year, 'depot', dp.name, 'status', a.status, 'rental_count', a.rental_count,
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

create or replace function public.worker_recall_lookup(p_token text, p_item_type text, p_model text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('title', r.title, 'recall_date', r.recall_date, 'action', r.action))
    from public.baby_recalls r
    where r.item_type = p_item_type and coalesce(p_model, '') <> '' and p_model ilike '%' || r.model_pattern || '%'), '[]');
end;
$$;

-- 반입 확인 (거점에 물품이 들어옴)
create or replace function public.worker_receive(p_token text, p_worker text, p_receipt_no text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.baby_donations;
begin
  perform private.require_admin(p_token);
  select * into d from public.baby_donations where receipt_no = upper(btrim(p_receipt_no)) for update;
  if d.id is null then
    raise exception '접수번호를 찾을 수 없어요.';
  end if;
  if d.status <> 'submitted' then
    raise exception '이미 반입 처리된 기부예요.';
  end if;
  update public.baby_donations set status = 'received', updated_at = now() where id = d.id;
  perform private.log_work(p_worker, 'receive', d.receipt_no);
  perform private.baby_notice(d.person_id, d.id, null, '물품이 거점에 반입됐어요. 검수·소독을 시작해요.');
end;
$$;

-- 검수·세척·소독 결과 (작업자 1차 확인 → 담당자 승인 대기)
create or replace function public.worker_inspect(p_token text, p_worker text, p_receipt_no text, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.baby_donations;
begin
  perform private.require_admin(p_token);
  select * into d from public.baby_donations where receipt_no = upper(btrim(p_receipt_no)) for update;
  if d.id is null then
    raise exception '접수번호를 찾을 수 없어요.';
  end if;
  if d.status not in ('received', 'inspecting') then
    raise exception '반입 확인을 먼저 해 주세요.';
  end if;
  if coalesce(p->>'result', '') not in ('pass', 'fail') then
    raise exception '검수 결과(합격·불합격)를 골라 주세요.';
  end if;
  if p->>'result' = 'fail' and coalesce(p->>'fail_kind', '') not in ('safety', 'other') then
    raise exception '불합격 이유(안전 문제인지)를 골라 주세요.';
  end if;

  insert into public.baby_inspections (donation_id, worker, checklist, recall, result, fail_kind, note, sanitized)
  values (d.id, p_worker, coalesce(p->'checklist', '{}'), p->'recall', p->>'result',
          case when p->>'result' = 'fail' then p->>'fail_kind' end, left(nullif(btrim(p->>'note'), ''), 500),
          coalesce(p->>'sanitized', '') = 'true');
  update public.baby_donations set status = 'awaiting_approval', updated_at = now() where id = d.id;
  perform private.log_work(p_worker, 'inspect', d.receipt_no);
  if coalesce(p->>'sanitized', '') = 'true' then
    perform private.log_work(p_worker, 'sanitize', d.receipt_no);
  end if;
end;
$$;

-- 대여 물품 건네주기 (예약 → 대여중)
create or replace function public.worker_handover(p_token text, p_worker text, p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.baby_rentals;
begin
  perform private.require_admin(p_token);
  select rt.* into r from public.baby_rentals rt join public.baby_assets a on a.id = rt.asset_id
  where (rt.rental_no = upper(btrim(p_code)) or a.asset_no = upper(btrim(p_code))) and rt.status = 'reserved'
  order by rt.created_at desc limit 1;
  if r.id is null then
    raise exception '수령 대기 중인 대여 예약이 없어요.';
  end if;
  update public.baby_rentals set status = 'rented', picked_up_at = now(), updated_at = now() where id = r.id;
  update public.baby_assets set status = 'rented', updated_at = now() where id = r.asset_id;
  perform private.log_work(p_worker, 'handover', r.rental_no);
  perform private.baby_notice(r.person_id, null, r.id, '물품을 받아 가셨어요. 반납 예정일은 ' || to_char(r.due_date, 'MM/DD') || '이에요.');
end;
$$;

-- 반납 확인 → 소독중 (기부자에게 사용 알림)
create or replace function public.worker_return(p_token text, p_worker text, p_code text, p_damaged boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.baby_rentals;
  a public.baby_assets;
  v_donor uuid;
  v_item text;
begin
  perform private.require_admin(p_token);
  select rt.* into r from public.baby_rentals rt join public.baby_assets x on x.id = rt.asset_id
  where (rt.rental_no = upper(btrim(p_code)) or x.asset_no = upper(btrim(p_code))) and rt.status = 'rented'
  order by rt.created_at desc limit 1;
  if r.id is null then
    raise exception '대여 중인 기록이 없어요.';
  end if;
  update public.baby_rentals set status = 'returned', returned_at = now(), damaged = coalesce(p_damaged, false),
         note = left(nullif(btrim(p_note), ''), 500), updated_at = now()
  where id = r.id;
  update public.baby_assets set status = 'sanitizing', rental_count = rental_count + 1, updated_at = now()
  where id = r.asset_id returning * into a;
  perform private.log_work(p_worker, 'return_check', a.asset_no);
  perform private.baby_notice(r.person_id, null, r.id, '반납이 확인됐어요. 이용해 주셔서 고마워요.');

  -- 기부 물품이면 기부자에게 '몇 가정에서 쓰였는지' 알림
  select d.person_id, it.name into v_donor, v_item
  from public.baby_donations d join public.baby_item_types it on it.code = d.item_type
  where d.id = a.donation_id;
  if v_donor is not null then
    perform private.baby_notice(v_donor, a.donation_id, null,
      '기부하신 ' || v_item || '가 지금까지 ' || a.rental_count || '가정에서 쓰였어요. 나눠 주셔서 고마워요.');
  end if;
end;
$$;

-- 세척·소독 완료 → 대여 가능
create or replace function public.worker_sanitized(p_token text, p_worker text, p_asset_no text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.baby_assets;
begin
  perform private.require_admin(p_token);
  select * into a from public.baby_assets where asset_no = upper(btrim(p_asset_no)) for update;
  if a.id is null then
    raise exception '물품번호를 찾을 수 없어요.';
  end if;
  if a.status <> 'sanitizing' then
    raise exception '소독 중인 물품이 아니에요.';
  end if;
  update public.baby_assets set status = 'available', updated_at = now() where id = a.id;
  perform private.log_work(p_worker, 'sanitize', a.asset_no);
end;
$$;

-- 작업자 첫 화면: 오늘 할 일 (개인정보 없이 번호·품목만)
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
    'to_receive', coalesce((select jsonb_agg(jsonb_build_object('code', d.receipt_no, 'item', it.name, 'icon', it.icon, 'depot', dp.name,
                      'delivery', d.delivery, 'expires_at', d.expires_at) order by d.created_at)
                    from public.baby_donations d join public.baby_item_types it on it.code = d.item_type
                    join public.baby_depots dp on dp.id = d.depot_id
                    where d.status = 'submitted' and d.expires_at > now()), '[]'),
    'to_inspect', coalesce((select jsonb_agg(jsonb_build_object('code', d.receipt_no, 'item', it.name, 'icon', it.icon, 'depot', dp.name,
                      'needs_check', it.needs_check) order by d.updated_at)
                    from public.baby_donations d join public.baby_item_types it on it.code = d.item_type
                    join public.baby_depots dp on dp.id = d.depot_id
                    where d.status in ('received', 'inspecting')), '[]'),
    'to_sanitize', coalesce((select jsonb_agg(jsonb_build_object('code', a.asset_no, 'item', it.name, 'icon', it.icon, 'depot', dp.name)
                      order by a.updated_at)
                    from public.baby_assets a join public.baby_item_types it on it.code = a.item_type
                    join public.baby_depots dp on dp.id = a.depot_id where a.status = 'sanitizing'), '[]'),
    'to_handover', coalesce((select jsonb_agg(jsonb_build_object('code', r.rental_no, 'asset_no', a.asset_no, 'item', it.name, 'icon', it.icon,
                      'depot', dp.name, 'start_date', r.start_date) order by r.start_date)
                    from public.baby_rentals r join public.baby_assets a on a.id = r.asset_id
                    join public.baby_item_types it on it.code = a.item_type join public.baby_depots dp on dp.id = a.depot_id
                    where r.status = 'reserved'), '[]'),
    'awaiting_approval', (select count(*) from public.baby_donations where status = 'awaiting_approval'));
end;
$$;

-- ---------- 담당자 (위탁기관·지자체) ----------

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
               'available', c.available, 'total', c.total) order by d.sort, it.sort)
      from public.baby_depots d cross join public.baby_item_types it
      join lateral (select count(*) filter (where a.status = 'available') as available, count(*) filter (where a.status <> 'retired') as total
                    from public.baby_assets a where a.depot_id = d.id and a.item_type = it.code) c on c.total > 0), '[]'),
    'work_today', (select count(*) from public.work_logs where created_at >= private.kst_today_start()));
end;
$$;

-- 기부 접수함 (이름은 가리고 연락처는 일부만)
create or replace function public.admin_baby_donations(p_token text, p_status text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'receipt_no', d.receipt_no, 'item', it.name, 'icon', it.icon,
             'needs_check', it.needs_check, 'model', d.model, 'made_year', d.made_year, 'condition', d.condition,
             'delivery', d.delivery, 'depot', dp.name, 'status', x.status, 'created_at', d.created_at, 'updated_at', d.updated_at,
             'expires_at', d.expires_at, 'donor', left(p.name, 1) || repeat('*', greatest(char_length(p.name) - 1, 1)),
             'photo', d.photos[1],
             'inspection', (select jsonb_build_object('worker', i.worker, 'result', i.result, 'fail_kind', i.fail_kind, 'sanitized', i.sanitized)
                              from public.baby_inspections i where i.donation_id = d.id order by i.created_at desc limit 1))
           order by case x.status when 'awaiting_approval' then 0 when 'received' then 1 when 'submitted' then 2 else 3 end, d.created_at desc)
    from public.baby_donations d
    cross join lateral (select case when d.status = 'submitted' and d.expires_at < now() then 'expired' else d.status end as status) x
    join public.baby_item_types it on it.code = d.item_type
    join public.baby_depots dp on dp.id = d.depot_id
    join private.persons p on p.id = d.person_id
    where p_status is null or x.status = p_status), '[]');
end;
$$;

-- 기부 상세 (개인정보 열람 → 기록)
create or replace function public.admin_baby_donation(p_token text, p_id uuid)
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
  select (to_jsonb(d) - 'ip_hash' - 'captcha_jti' - 'person_id') || jsonb_build_object(
           'item', it.name, 'icon', it.icon, 'needs_check', it.needs_check, 'accept_note', it.accept_note, 'depot', dp.name,
           'person', jsonb_build_object('name', p.name, 'phone', p.phone, 'address', p.address, 'verified_via', p.verified_via, 'consents', p.consents),
           'inspections', coalesce((select jsonb_agg(to_jsonb(i) - 'donation_id' order by i.created_at desc) from public.baby_inspections i
                                     where i.donation_id = d.id), '[]'),
           'asset', (select jsonb_build_object('asset_no', a.asset_no, 'status', a.status, 'rental_count', a.rental_count)
                       from public.baby_assets a where a.id = d.asset_id)),
         d.person_id
    into v, v_person
  from public.baby_donations d
  join public.baby_item_types it on it.code = d.item_type
  join public.baby_depots dp on dp.id = d.depot_id
  join private.persons p on p.id = d.person_id
  where d.id = p_id;
  if v_person is not null then
    insert into private.person_access_logs (person_id, viewer, purpose) values (v_person, v_admin, '기부 상세 확인');
  end if;
  return v;
end;
$$;

-- 최종 승인(물품 편입) 또는 불합격
create or replace function public.admin_baby_decide(p_token text, p_id uuid, p_decision text, p_reject_kind text default null, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  d public.baby_donations;
  v_type public.baby_item_types;
  v_depot public.baby_depots;
  v_no text;
  v_asset uuid;
begin
  select * into d from public.baby_donations where id = p_id for update;
  if d.id is null then
    raise exception '기부 건을 찾을 수 없어요.';
  end if;
  if d.status in ('passed', 'rejected') then
    raise exception '이미 처리된 기부예요.';
  end if;
  select * into v_type from public.baby_item_types where code = d.item_type;
  select * into v_depot from public.baby_depots where id = d.depot_id;

  if p_decision = 'approve' then
    if d.status <> 'awaiting_approval' then
      raise exception '작업자 검수가 끝난 뒤에 승인할 수 있어요.';
    end if;
    if not exists (select 1 from public.baby_inspections i where i.donation_id = d.id and i.result = 'pass') then
      raise exception '작업자 검수에서 합격한 물품만 승인할 수 있어요.';
    end if;
    v_no := d.depot_id || '-' || d.item_type || '-' || lpad((
      select count(*) + 1 from public.baby_assets a where a.depot_id = d.depot_id and a.item_type = d.item_type)::text, 3, '0');
    insert into public.baby_assets (asset_no, item_type, model, made_year, depot_id, owner, manager, status, donation_id)
    values (v_no, d.item_type, d.model, d.made_year, d.depot_id, v_depot.owner, v_depot.org, 'available', d.id)
    returning id into v_asset;
    update public.baby_donations set status = 'passed', asset_id = v_asset, updated_at = now() where id = d.id;
    update public.baby_inspections set approved_by = v_admin, approved_at = now()
    where id = (select id from public.baby_inspections where donation_id = d.id order by created_at desc limit 1);
    perform private.baby_notice(d.person_id, d.id, null,
      '기부하신 ' || v_type.name || '가 검수·소독을 마치고 ' || v_depot.owner || ' 대여 물품(' || v_no || ')으로 등록됐어요. 이제 이웃이 빌려 쓸 수 있어요.');
    perform private.log_action(v_admin, 'baby_donation', d.id::text, 'approve', v_no);
    return jsonb_build_object('asset_no', v_no);
  elsif p_decision = 'reject' then
    if coalesce(p_reject_kind, '') not in ('safety', 'other') then
      raise exception '불합격 이유가 안전 문제인지 골라 주세요.';
    end if;
    if nullif(btrim(p_reason), '') is null then
      raise exception '불합격 사유를 입력해 주세요. 기부자에게 안내돼요.';
    end if;
    update public.baby_donations set status = 'rejected', reject_kind = p_reject_kind, reject_reason = btrim(p_reason), updated_at = now()
    where id = d.id;
    perform private.baby_notice(d.person_id, d.id, null,
      case when p_reject_kind = 'safety'
        then '안전 기준에 맞지 않아 대여 물품으로 쓸 수 없어요(' || btrim(p_reason) || '). 안전을 위해 폐기를 안내드려요.'
        else '대여 물품으로 등록하지 못했어요(' || btrim(p_reason) || '). 돌려받으시거나 바꿈터 나눔 글로 이웃에게 넘길 수 있어요.' end);
    perform private.log_action(v_admin, 'baby_donation', d.id::text, 'reject', btrim(p_reason));
    return jsonb_build_object('rejected', true);
  end if;
  raise exception '알 수 없는 처리예요.';
end;
$$;

-- 대여 물품 현황판: 거점 → 품목 → 물품 하나하나 (수기 대장 대신)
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
        select jsonb_agg(jsonb_build_object('item_type', it.code, 'item', it.name, 'icon', it.icon,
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

-- 물품 상태 직접 변경 (수리·폐기·소독 등). 예약·대여는 대여 처리로만 바뀐다
create or replace function public.admin_baby_set_asset(p_token text, p_asset_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
begin
  if p_status not in ('inspecting', 'sanitizing', 'available', 'retired') then
    raise exception '바꿀 수 없는 상태예요.';
  end if;
  if exists (select 1 from public.baby_rentals where asset_id = p_asset_id and status in ('reserved', 'rented')) then
    raise exception '예약·대여 중인 물품이에요. 대여 관리에서 반납·취소를 먼저 처리해 주세요.';
  end if;
  update public.baby_assets set status = p_status, note = coalesce(nullif(btrim(p_note), ''), note), updated_at = now()
  where id = p_asset_id;
  if not found then
    raise exception '물품을 찾을 수 없어요.';
  end if;
  perform private.log_action(v_admin, 'baby_asset', p_asset_id::text, 'status:' || p_status, nullif(btrim(p_note), ''));
end;
$$;

-- 대여 관리 목록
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
             'item', it.name, 'icon', it.icon, 'depot', d.name, 'start_date', r.start_date, 'due_date', r.due_date,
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

-- 대여 처리: 수령(handover)·반납(return)·연장(extend)·취소(cancel)
create or replace function public.admin_baby_rental_action(p_token text, p_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  r public.baby_rentals;
  v_type public.baby_item_types;
begin
  select * into r from public.baby_rentals where id = p_id for update;
  if r.id is null then
    raise exception '대여 기록을 찾을 수 없어요.';
  end if;
  select it.* into v_type from public.baby_item_types it join public.baby_assets a on a.item_type = it.code where a.id = r.asset_id;

  if p_action = 'handover' then
    perform public.worker_handover(p_token, v_admin, r.rental_no);
  elsif p_action = 'return' then
    perform public.worker_return(p_token, v_admin, r.rental_no, false, null);
  elsif p_action = 'extend' then
    if r.status <> 'rented' then
      raise exception '대여 중일 때만 연장할 수 있어요.';
    end if;
    if r.extended then
      raise exception '연장은 한 번만 할 수 있어요.';
    end if;
    update public.baby_rentals set due_date = due_date + v_type.extend_days, extended = true, updated_at = now() where id = r.id;
    perform private.baby_notice(r.person_id, null, r.id, '대여 기간이 ' || v_type.extend_days || '일 연장됐어요.');
  elsif p_action = 'cancel' then
    if r.status <> 'reserved' then
      raise exception '수령 전 예약만 취소할 수 있어요.';
    end if;
    update public.baby_rentals set status = 'canceled', updated_at = now() where id = r.id;
    update public.baby_assets set status = 'available', updated_at = now() where id = r.asset_id;
  else
    raise exception '알 수 없는 처리예요.';
  end if;
  perform private.log_action(v_admin, 'baby_rental', r.id::text, p_action);
end;
$$;

-- 리포트: 찾았지만 없었던 수요 · 작업 실적 · 기부 흐름 · 많이 쓰인 물품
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
        select coalesce(it.name, l.item_word, '(품목 미상)') as item, coalesce(l.area, '지역 미지정') as area,
               count(*) as total, count(*) filter (where not l.matched or coalesce(l.available, 0) = 0) as unmet,
               count(*) filter (where not l.matched) as not_held
        from public.baby_demand_logs l left join public.baby_item_types it on it.code = l.item_type
        where l.created_at > v_since group by 1, 2) x), '[]'),
    'demand_questions', coalesce((
      select jsonb_agg(jsonb_build_object('question', l.question, 'matched', l.matched, 'available', l.available, 'at', l.created_at)
                       order by l.created_at desc)
      from (select * from public.baby_demand_logs where created_at > v_since and (not matched or coalesce(available, 0) = 0)
            order by created_at desc limit 15) l), '[]'),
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
    'top_assets', coalesce((
      select jsonb_agg(jsonb_build_object('asset_no', a.asset_no, 'item', it.name, 'depot', d.name, 'rental_count', a.rental_count,
                                          'donated', a.donation_id is not null) order by a.rental_count desc)
      from (select * from public.baby_assets where status <> 'retired' order by rental_count desc limit 8) a
      join public.baby_item_types it on it.code = a.item_type join public.baby_depots d on d.id = a.depot_id), '[]'));
end;
$$;

-- 공유누리 등록용: 거점 × 품목 한 줄 (소유가 지자체인 물품만)
create or replace function public.admin_baby_export(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             '자원명', d.name || ' ' || it.name, '자원분류', '물품 > 육아용품 > ' || it.name, '소유기관', d.owner, '관리기관', d.org,
             '주소', d.address, '위도', d.lat, '경도', d.lng, '보유수량', c.total, '대여가능수량', c.available,
             '대여기간', it.rental_days || '일 (연장 ' || it.extend_days || '일 1회)', '1인 대여', it.per_person || '점',
             '이용료', it.fee, '운영시간', d.open_hours, '연락처', d.contact,
             '신청방법', '서로서로(aichallenge.shop)에서 신청 후 거점 방문 수령') order by d.sort, it.sort)
    from public.baby_depots d cross join public.baby_item_types it
    join lateral (select count(*) filter (where a.status = 'available') as available, count(*) filter (where a.status <> 'retired') as total
                  from public.baby_assets a where a.depot_id = d.id and a.item_type = it.code) c on c.total > 0
    where d.owner like '%구' or d.owner like '%시' or d.owner like '%군'), '[]');
end;
$$;

-- ---------- 권한 ----------

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.worker_lookup(text, text)',
    'public.worker_recall_lookup(text, text, text)',
    'public.worker_receive(text, text, text)',
    'public.worker_inspect(text, text, text, jsonb)',
    'public.worker_handover(text, text, text)',
    'public.worker_return(text, text, text, boolean, text)',
    'public.worker_sanitized(text, text, text)',
    'public.worker_today(text, text)',
    'public.admin_baby_overview(text)',
    'public.admin_baby_donations(text, text)',
    'public.admin_baby_donation(text, uuid)',
    'public.admin_baby_decide(text, uuid, text, text, text)',
    'public.admin_baby_board(text)',
    'public.admin_baby_set_asset(text, uuid, text, text)',
    'public.admin_baby_rentals(text, text)',
    'public.admin_baby_rental_action(text, uuid, text)',
    'public.admin_baby_report(text, integer)',
    'public.admin_baby_export(text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;

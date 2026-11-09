-- 모음터 개인 물품 중 육아용품 대여 품목(baby_item_types) 밖의 물품 접수
-- 의류·도서·공구·캠핑용품 등은 대여 재고 구조(거점 × 품목 카드)에 넣지 않고 따로 받는다.
-- baby_item_types에 넣으면 baby_find·baby_sync_resources·대여 화면에 함께 나오기 때문이다.
-- 절차: submitted(신청) → received(접수·거점 반입) → inspecting(검수) → approved(승인) → published(나눔터 표출)
-- 공개 함수는 이름·연락처·주소를 돌려주지 않는다. 나눔터 카드의 연락처는 거점 연락처다.

create table public.personal_goods (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique default ('G' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))),
  person_id uuid not null references private.persons (id),
  category text not null check (category in ('baby', 'clothes', 'books', 'tools', 'camping', 'other')),
  item_name text not null check (char_length(item_name) between 1 and 50),
  model text,
  made_year integer,
  condition text not null check (condition in ('상', '중', '하')),
  description text,
  photos text[] not null default '{}',
  delivery text not null check (delivery in ('dropoff', 'pickup')),
  depot_id text not null references public.baby_depots (id),
  pickup_time text,
  status text not null default 'submitted'
    check (status in ('submitted', 'received', 'inspecting', 'approved', 'published', 'rejected', 'expired')),
  expires_at timestamptz not null default now() + interval '14 days',  -- 반입 기한
  reject_reason text,
  resource_id uuid references public.resources (id) on delete set null,
  use_count integer not null default 0 check (use_count >= 0),         -- 이웃이 이용한 횟수 (담당자 기록)
  ip_hash text,
  captcha_jti text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index personal_goods_status_idx on public.personal_goods (status, created_at);
alter table public.personal_goods enable row level security; -- 함수로만

-- ---------- 공개: 신청 (서버만 아는 submit_token) ----------

create or replace function public.submit_personal_goods(p_token text, p jsonb, p_ip_hash text, p_jti text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid;
  v_receipt text;
  v_depot public.baby_depots;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if p_ip_hash is null or p_jti is null then
    raise exception 'invalid request';
  end if;
  -- 하루 10건은 육아용품 기부와 합쳐서 센다
  if (select count(*) from public.personal_goods where ip_hash = p_ip_hash and created_at >= private.kst_today_start())
     + (select count(*) from public.baby_donations where ip_hash = p_ip_hash and created_at >= private.kst_today_start()) >= 10 then
    raise exception 'RATE_LIMIT';
  end if;
  if exists (select 1 from public.baby_donations where captcha_jti = p_jti) then
    raise exception 'duplicate captcha_jti';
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
  if coalesce(p->>'category', '') not in ('baby', 'clothes', 'books', 'tools', 'camping', 'other') then
    raise exception '등록할 물품의 분류를 골라 주세요.';
  end if;
  if char_length(btrim(coalesce(p->>'item_name', ''))) not between 1 and 50 then
    raise exception '품목 이름을 50자 이내로 입력해 주세요.';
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

  insert into public.personal_goods
    (person_id, category, item_name, model, made_year, condition, description, photos, delivery, depot_id, pickup_time, ip_hash, captcha_jti)
  values
    (v_person, p->>'category', btrim(p->>'item_name'), left(nullif(btrim(p->>'model'), ''), 100), nullif(p->>'made_year', '')::integer,
     p->>'condition', nullif(btrim(p->>'description'), ''), private.valid_photos(p->'photos', 'submissions'), p->>'delivery', v_depot.id,
     case when p->>'delivery' = 'pickup' then left(nullif(btrim(p->>'pickup_time'), ''), 100) end, p_ip_hash, p_jti)
  returning receipt_no into v_receipt;
  return v_receipt;
end;
$$;

-- ---------- 공개: 진행 조회 (접수번호를 아는 사람만, 개인정보 없음) ----------

create or replace function public.personal_goods_status(p_receipt_no text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'receipt_no', g.receipt_no, 'category', g.category, 'item_name', g.item_name, 'model', g.model,
    'depot', d.name, 'depot_address', d.address, 'depot_hours', d.open_hours, 'delivery', g.delivery,
    'status', case when g.status = 'submitted' and g.expires_at < now() then 'expired' else g.status end,
    'created_at', g.created_at, 'expires_at', g.expires_at, 'reject_reason', g.reject_reason,
    'use_count', g.use_count, 'listed', coalesce(r.status = 'approved', false))
  from public.personal_goods g
  join public.baby_depots d on d.id = g.depot_id
  left join public.resources r on r.id = g.resource_id
  where g.receipt_no = upper(btrim(p_receipt_no));
$$;

-- ---------- 담당자: 목록·상태 변경·이용 횟수 (서버만 아는 admin_token) ----------

create or replace function public.admin_baby_goods_list(p_token text, p_status text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', g.id, 'receipt_no', g.receipt_no, 'category', g.category, 'item_name', g.item_name,
             'model', g.model, 'made_year', g.made_year, 'condition', g.condition, 'description', g.description, 'photos', g.photos,
             'delivery', g.delivery, 'depot', d.name, 'status', x.status, 'reject_reason', g.reject_reason, 'use_count', g.use_count,
             'created_at', g.created_at, 'expires_at', g.expires_at, 'listed', coalesce(r.status = 'approved', false),
             'donor', left(p.name, 1) || repeat('*', greatest(char_length(p.name) - 1, 1)))
           order by g.created_at desc)
    from public.personal_goods g
    cross join lateral (select case when g.status = 'submitted' and g.expires_at < now() then 'expired' else g.status end as status) x
    join public.baby_depots d on d.id = g.depot_id
    join private.persons p on p.id = g.person_id
    left join public.resources r on r.id = g.resource_id
    where p_status is null or x.status = p_status), '[]');
end;
$$;

create or replace function public.admin_baby_goods_set_status(p_token text, p_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  g public.personal_goods;
  v_depot public.baby_depots;
  v_next text;
  v_resource uuid;
begin
  select * into g from public.personal_goods where id = p_id for update;
  if g.id is null then
    raise exception '접수 건을 찾을 수 없어요.';
  end if;
  if g.status in ('published', 'rejected', 'expired') then
    raise exception '이미 처리가 끝난 건이에요.';
  end if;

  if p_status = 'rejected' then
    if char_length(btrim(coalesce(p_reason, ''))) < 2 then
      raise exception '반려 사유를 입력해 주세요.';
    end if;
  else
    v_next := case g.status when 'submitted' then 'received' when 'received' then 'inspecting' when 'inspecting' then 'approved' when 'approved' then 'published' end;
    if p_status is distinct from v_next then
      raise exception '다음 단계로만 넘길 수 있어요.';
    end if;
  end if;

  -- 수거 주소는 수거가 끝나면 바로 지운다 (신청서 동의 내용)
  if p_status in ('received', 'rejected') then
    update private.persons set address = null where id = g.person_id;
  end if;

  if p_status = 'published' then
    select * into v_depot from public.baby_depots where id = g.depot_id;
    insert into public.resources as t
      (source, external_id, category, class_name, name, address, sido, sigungu, lat, lng, provider, is_free, open_hours,
       apply_method, contact, description, status, data_source, verified_at, updated_at)
    values
      ('local', 'personal-' || g.receipt_no, 'goods', '개인 등록 물품 > ' || g.item_name,
       '[나눔] ' || g.item_name || coalesce(' ' || g.model, '') || ' · ' || v_depot.name, v_depot.address, v_depot.sido, v_depot.sigungu,
       v_depot.lat, v_depot.lng, v_depot.org, true, v_depot.open_hours, '거점에 문의', v_depot.contact,
       concat_ws(' · ', '상태 ' || g.condition, g.description), 'approved', '서로서로 모음터 개인 등록', now(), now())
    on conflict (source, external_id) do update set status = 'approved', hidden_reason = null, updated_at = now()
    returning id into v_resource;
  end if;

  update public.personal_goods
  set status = p_status,
      reject_reason = case when p_status = 'rejected' then btrim(p_reason) end,
      resource_id = coalesce(v_resource, resource_id),
      updated_at = now()
  where id = g.id;
  perform private.log_action(v_admin, 'personal_goods', g.id::text, p_status, p_reason);
end;
$$;

create or replace function public.admin_baby_goods_set_uses(p_token text, p_id uuid, p_count integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
begin
  if p_count is null or p_count < 0 then
    raise exception '이용 횟수를 0 이상으로 입력해 주세요.';
  end if;
  update public.personal_goods set use_count = p_count, updated_at = now() where id = p_id and status = 'published';
  if not found then
    raise exception '나눔터에 표출 중인 건만 기록할 수 있어요.';
  end if;
  perform private.log_action(v_admin, 'personal_goods', p_id::text, 'set_uses', p_count::text);
end;
$$;

-- 나눔이 끝났거나 잠시 내릴 때: 나눔터 표출만 끄고 켠다 (진행 상태는 published 그대로, 조회 화면에는 '표출 중지')
create or replace function public.admin_baby_goods_set_listed(p_token text, p_id uuid, p_listed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  v_resource uuid;
begin
  select resource_id into v_resource from public.personal_goods where id = p_id and status = 'published';
  if v_resource is null then
    raise exception '나눔터에 등록된 건만 표출을 바꿀 수 있어요.';
  end if;
  update public.resources
  set status = case when p_listed then 'approved' else 'hidden' end,
      hidden_reason = case when p_listed then null else '개인 물품 나눔 종료' end,
      updated_at = now()
  where id = v_resource;
  perform private.log_action(v_admin, 'personal_goods', p_id::text, case when p_listed then 'list' else 'unlist' end, null);
end;
$$;

-- 서버는 anon 키로 부르고, 함수 안에서 토큰을 확인한다 (0016과 같은 방식)
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.submit_personal_goods(text, jsonb, text, text)',
    'public.personal_goods_status(text)',
    'public.admin_baby_goods_list(text, text)',
    'public.admin_baby_goods_set_status(text, uuid, text, text)',
    'public.admin_baby_goods_set_uses(text, uuid, integer)',
    'public.admin_baby_goods_set_listed(text, uuid, boolean)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;

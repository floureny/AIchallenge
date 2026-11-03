-- 관리자 화면 2/2: 관리자만 부를 수 있는 함수 (모든 함수 첫 줄에서 private.require_admin(p_token)으로 확인)
--  1) 모음터 신청 검토·승인·등록·반려   2) 자원 목록·수정·숨김·갱신 확인   3) 엑셀 가져오기·내보내기
--  4) 대시보드·검색 수요 리포트          5) 데이터 품질 점수                 6) 링크 점검 현황
--  7) 중복 후보·병합                      8) 동기화 상태

-- ---------- 공통 ----------

-- 두 좌표 사이 거리(m)
create or replace function private.distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when lat1 is null or lng1 is null or lat2 is null or lng2 is null then null else
    round(6371000 * 2 * asin(sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))::integer end;
$$;

-- 링크 상태: ok / suspect(1번 실패) / dead(연속 2번 이상 실패) / unchecked / none(링크 없음)
create or replace function private.link_state(p_url text, p_ok boolean, p_fail integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(btrim(p_url), '') = '' then 'none'
    when p_ok is null then 'unchecked'
    when p_ok then 'ok'
    when p_fail >= 2 then 'dead'
    else 'suspect' end;
$$;

-- 자원 입력값 검증 (수정·가져오기·등록 공통). 오류 메시지는 한글로 그대로 화면에 보인다
create or replace function private.validate_resource(p jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p ? 'category' and coalesce(p->>'category', '') not in ('meeting', 'lecture', 'sports', 'parking', 'culture', 'goods', 'education', 'other') then
    raise exception '분류가 올바르지 않아요: %', coalesce(p->>'category', '(빈 값)');
  end if;
  if p ? 'name' and char_length(btrim(coalesce(p->>'name', ''))) not between 2 and 200 then
    raise exception '자원 이름은 2~200자로 입력해 주세요.';
  end if;
  if coalesce(btrim(p->>'booking_url'), '') <> '' and btrim(p->>'booking_url') !~* '^https?://\S+$' then
    raise exception '예약 주소는 http:// 또는 https://로 시작해야 해요: %', p->>'booking_url';
  end if;
  if coalesce(btrim(p->>'image_url'), '') <> '' and btrim(p->>'image_url') !~* '^https?://\S+$' then
    raise exception '사진 주소는 http:// 또는 https://로 시작해야 해요.';
  end if;
  if coalesce(p->>'lat', '') <> '' and ((p->>'lat')::double precision not between 33 and 39 or (p->>'lng')::double precision not between 124 and 132) then
    raise exception '좌표가 우리나라 범위를 벗어났어요 (위도 33~39, 경도 124~132).';
  end if;
  if coalesce(p->>'capacity', '') <> '' and (p->>'capacity')::numeric not between 0 and 1000000 then
    raise exception '수량은 0 이상 숫자로 입력해 주세요.';
  end if;
  if char_length(coalesce(p->>'description', '')) > 5000 then
    raise exception '설명은 5000자 이내로 입력해 주세요.';
  end if;
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception '숫자 칸(좌표·수량)에 숫자가 아닌 값이 있어요.';
end;
$$;

-- 빈 문자열은 null로
create or replace function private.txt(p jsonb, k text, maxlen integer default 1000)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(nullif(btrim(p->>k), ''), maxlen);
$$;

revoke all on function private.distance_m(double precision, double precision, double precision, double precision) from public;
revoke all on function private.link_state(text, boolean, integer) from public;
revoke all on function private.validate_resource(jsonb) from public;
revoke all on function private.txt(jsonb, text, integer) from public;

-- ---------- 1) 모음터 신청 ----------

-- 민간·지자체 신청을 한 목록으로. 처리 대기(신청·검토중)를 오래된 순으로 먼저 보여 준다.
-- 방치된 신청: 신청·검토중 상태에서 7일 넘게 아무 처리가 없던 것
create or replace function public.admin_list_applications(p_token text,
  p_kind text default null, p_status text default null, p_q text default null,
  p_stale_only boolean default false, p_page integer default 1, p_size integer default 20)
returns table (kind text, id uuid, seq bigint, receipt_no text, title text, org text, region text, status text,
               created_at timestamptz, updated_at timestamptz, idle_days integer, stale boolean, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_admin(p_token);
  return query
  with apps as (
    select 'private'::text as kind, s.id, s.seq, s.receipt_no, s.name as title, s.provider as org,
           nullif(btrim(split_part(s.address, ' ', 1) || ' ' || split_part(s.address, ' ', 2)), '') as region,
           s.status, s.created_at, s.updated_at
    from public.submissions s
    union all
    select 'agency', a.id, a.seq, a.receipt_no,
           (a.services->0->>'name') || case when jsonb_array_length(a.services) > 1
             then ' 외 ' || (jsonb_array_length(a.services) - 1) || '건' else '' end,
           a.agency, a.sido || coalesce(' ' || a.sigungu, ''), a.status, a.created_at, a.updated_at
    from public.agency_applications a
  ),
  marked as (
    select x.*, (x.status in ('submitted', 'reviewing') and x.updated_at < now() - interval '7 days') as stale
    from apps x
  )
  select m.kind, m.id, m.seq, m.receipt_no, m.title, m.org, m.region, m.status, m.created_at, m.updated_at,
         extract(day from now() - m.updated_at)::integer, m.stale, count(*) over ()
  from marked m
  where (p_kind is null or m.kind = p_kind)
    and (p_status is null or m.status = p_status)
    and (not p_stale_only or m.stale)
    and (p_q is null or m.title ilike '%' || p_q || '%' or m.org ilike '%' || p_q || '%' or m.receipt_no = upper(btrim(p_q)))
  order by (m.status in ('submitted', 'reviewing')) desc,
           case when m.status in ('submitted', 'reviewing') then m.created_at end asc,
           m.created_at desc
  limit least(greatest(p_size, 1), 100) offset (greatest(p_page, 1) - 1) * least(greatest(p_size, 1), 100);
end;
$$;

-- 신청서 전체 (담당자 연락처 포함) + 처리 기록 + 등록된 자원
create or replace function public.admin_get_application(p_token text, p_kind text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform private.require_admin(p_token);
  if p_kind = 'private' then
    select to_jsonb(s) - 'ip_hash' - 'captcha_jti' into v from public.submissions s where s.id = p_id;
  elsif p_kind = 'agency' then
    select to_jsonb(a) - 'ip_hash' - 'captcha_jti' into v from public.agency_applications a where a.id = p_id;
  else
    raise exception '신청 종류가 올바르지 않아요.';
  end if;
  if v is null then
    return null;
  end if;
  return v || jsonb_build_object(
    'kind', p_kind,
    'actions', coalesce((select jsonb_agg(jsonb_build_object('admin', l.admin_email, 'action', l.action, 'note', l.note, 'at', l.created_at)
                                 order by l.created_at desc)
                         from public.admin_actions l where l.target_type = p_kind and l.target_id = p_id::text), '[]'),
    'resources', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'status', r.status, 'source', r.source) order by r.name)
                           from public.resources r where r.application_id = p_id), '[]'));
end;
$$;

-- 상태 변경: 신청 ↔ 검토중 → 승인, 반려(사유 필수). 등록(published)은 admin_publish_* 로만
create or replace function public.admin_set_application_status(p_token text, p_kind text, p_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  v_current text;
  v_note text := nullif(btrim(p_note), '');
begin
  if p_status not in ('submitted', 'reviewing', 'approved', 'rejected') then
    raise exception '바꿀 수 없는 상태예요.';
  end if;
  if p_status = 'rejected' and v_note is null then
    raise exception '반려 사유를 입력해 주세요. 신청자가 진행 조회에서 볼 수 있어요.';
  end if;

  if p_kind = 'private' then
    select s.status into v_current from public.submissions s where s.id = p_id for update;
  elsif p_kind = 'agency' then
    select a.status into v_current from public.agency_applications a where a.id = p_id for update;
  else
    raise exception '신청 종류가 올바르지 않아요.';
  end if;
  if v_current is null then
    raise exception '신청을 찾을 수 없어요.';
  end if;
  if v_current = 'published' then
    raise exception '이미 등록(표출)된 신청이에요. 자원 관리에서 숨기거나 수정해 주세요.';
  end if;

  if p_kind = 'private' then
    update public.submissions set status = p_status, review_note = coalesce(v_note, review_note), updated_at = now(),
           reviewed_at = case when p_status in ('approved', 'rejected') then now() else reviewed_at end
    where id = p_id;
  else
    update public.agency_applications set status = p_status, review_note = coalesce(v_note, review_note), updated_at = now(),
           reviewed_at = case when p_status in ('approved', 'rejected') then now() else reviewed_at end
    where id = p_id;
  end if;
  perform private.log_action(v_admin, p_kind, p_id::text, 'status:' || p_status, v_note);
end;
$$;

-- 민간 신청 등록(표출): 관리자가 다듬은 내용으로 자원(source='private')을 만든다. 다시 부르면 같은 자원을 고친다.
create or replace function public.admin_publish_submission(p_token text, p_id uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  s public.submissions;
  v_id uuid;
begin
  select * into s from public.submissions where id = p_id for update;
  if s.id is null then
    raise exception '신청을 찾을 수 없어요.';
  end if;
  if s.status not in ('approved', 'published') then
    raise exception '승인한 뒤에 등록할 수 있어요.';
  end if;
  perform private.validate_resource(p || jsonb_build_object('name', coalesce(p->>'name', s.name), 'category', coalesce(p->>'category', s.category)));

  insert into public.resources as t
    (source, external_id, category, name, address, address_detail, sido, sigungu, lat, lng, booking_url, provider,
     fee, is_free, open_hours, target, apply_method, contact, description, capacity, photos, status, application_id,
     verified_at, updated_at)
  values
    ('private', 'sub-' || s.seq, coalesce(p->>'category', s.category), coalesce(private.txt(p, 'name', 200), s.name),
     coalesce(private.txt(p, 'address', 300), s.address), private.txt(p, 'address_detail', 300),
     private.txt(p, 'sido', 50), private.txt(p, 'sigungu', 50),
     nullif(p->>'lat', '')::double precision, nullif(p->>'lng', '')::double precision, private.txt(p, 'booking_url'),
     coalesce(private.txt(p, 'provider', 200), s.provider), private.txt(p, 'fee', 200), (p->>'is_free')::boolean,
     private.txt(p, 'open_hours', 300), private.txt(p, 'target', 200), private.txt(p, 'apply_method', 300),
     private.txt(p, 'contact', 100), private.txt(p, 'description', 5000), nullif(p->>'capacity', '')::integer,
     s.photos, 'approved', s.id, now(), now())
  on conflict (source, external_id) do update set
    category = excluded.category, name = excluded.name, address = excluded.address, address_detail = excluded.address_detail,
    sido = excluded.sido, sigungu = excluded.sigungu, lat = excluded.lat, lng = excluded.lng, booking_url = excluded.booking_url,
    provider = excluded.provider, fee = excluded.fee, is_free = excluded.is_free, open_hours = excluded.open_hours,
    target = excluded.target, apply_method = excluded.apply_method, contact = excluded.contact,
    description = excluded.description, capacity = excluded.capacity, status = 'approved', verified_at = now(), updated_at = now()
  returning t.id into v_id;

  update public.submissions set status = 'published', resource_id = v_id, updated_at = now(),
         reviewed_at = coalesce(reviewed_at, now())
  where id = p_id;
  perform private.log_action(v_admin, 'private', p_id::text, 'publish', null, jsonb_build_object('resource_id', v_id));
  return v_id;
end;
$$;

-- 지자체 신청 등록(표출): 서비스마다 자원(source='local') 1건. 자원 목록 파일은 '엑셀 가져오기'로 따로 넣는다.
create or replace function public.admin_publish_agency(p_token text, p_id uuid, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  a public.agency_applications;
  it jsonb;
  i integer := 0;
begin
  select * into a from public.agency_applications where id = p_id for update;
  if a.id is null then
    raise exception '신청을 찾을 수 없어요.';
  end if;
  if a.status not in ('approved', 'published') then
    raise exception '승인한 뒤에 등록할 수 있어요.';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception '등록할 서비스를 하나 이상 골라 주세요.';
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    perform private.validate_resource(it);
    insert into public.resources as t
      (source, external_id, category, name, address, address_detail, sido, sigungu, lat, lng, booking_url, provider,
       fee, is_free, open_hours, target, apply_method, contact, description, capacity, status, application_id,
       data_source, verified_at, updated_at)
    values
      ('local', 'app-' || a.seq || '-' || coalesce(it->>'key', i::text), it->>'category', btrim(it->>'name'),
       private.txt(it, 'address', 300), private.txt(it, 'address_detail', 300),
       coalesce(private.txt(it, 'sido', 50), a.sido), coalesce(private.txt(it, 'sigungu', 50), a.sigungu),
       nullif(it->>'lat', '')::double precision, nullif(it->>'lng', '')::double precision, private.txt(it, 'booking_url'),
       coalesce(private.txt(it, 'provider', 200), a.agency), private.txt(it, 'fee', 200), (it->>'is_free')::boolean,
       private.txt(it, 'open_hours', 300), private.txt(it, 'target', 200), private.txt(it, 'apply_method', 300),
       private.txt(it, 'contact', 100), private.txt(it, 'description', 5000), nullif(it->>'capacity', '')::integer,
       'approved', a.id, a.agency, now(), now())
    on conflict (source, external_id) do update set
      category = excluded.category, name = excluded.name, address = excluded.address, address_detail = excluded.address_detail,
      sido = excluded.sido, sigungu = excluded.sigungu, lat = excluded.lat, lng = excluded.lng,
      booking_url = excluded.booking_url, provider = excluded.provider, fee = excluded.fee, is_free = excluded.is_free,
      open_hours = excluded.open_hours, target = excluded.target, apply_method = excluded.apply_method,
      contact = excluded.contact, description = excluded.description, capacity = excluded.capacity,
      status = 'approved', verified_at = now(), updated_at = now();
  end loop;

  update public.agency_applications set status = 'published', updated_at = now(), reviewed_at = coalesce(reviewed_at, now())
  where id = p_id;
  perform private.log_action(v_admin, 'agency', p_id::text, 'publish', null, jsonb_build_object('count', i));
  return i;
end;
$$;


-- ---------- 2) 자원 관리 ----------

-- 관리자 자원 검색 조건 (p: q, source, sido, sigungu, category, status, flag)
-- flag: stale(90일 넘게 갱신 안 됨) / dead / suspect / lowq(품질 50점 미만) / nolink / hidden
create or replace function private.admin_resources(p jsonb)
returns setof public.resources
language sql
stable
security definer
set search_path = ''
as $$
  select r.*
  from public.resources r
  left join public.link_checks c on c.url = r.booking_url
  where (p->>'source' is null or r.source = p->>'source')
    and (p->>'sido' is null or r.sido = p->>'sido')
    and (p->>'sigungu' is null or r.sigungu = p->>'sigungu')
    and (p->>'category' is null or r.category = p->>'category')
    and (p->>'status' is null or r.status = p->>'status')
    and (p->>'q' is null or r.name ilike '%' || (p->>'q') || '%' or r.address ilike '%' || (p->>'q') || '%'
         or r.provider ilike '%' || (p->>'q') || '%' or r.external_id = p->>'q' or r.id::text = p->>'q')
    and (case p->>'flag'
           when 'stale' then private.last_refreshed(r) < now() - interval '90 days'
           when 'dead' then c.ok is false and c.fail_count >= 2
           when 'suspect' then c.ok is false and c.fail_count = 1
           when 'lowq' then private.quality_score(r) < 50
           when 'nolink' then coalesce(btrim(r.booking_url), '') = ''
           else true end);
$$;
revoke all on function private.admin_resources(jsonb) from public;

create or replace function public.admin_list_resources(p_token text, p jsonb default '{}', p_page integer default 1, p_size integer default 30)
returns table (id uuid, source text, category text, name text, sido text, sigungu text, address text, provider text,
               booking_url text, status text, last_refreshed timestamptz, stale boolean, quality integer, link_state text,
               total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_admin(p_token);
  return query
  select r.id, r.source, r.category, r.name, r.sido, r.sigungu, r.address, r.provider, r.booking_url, r.status,
         private.last_refreshed(r), private.last_refreshed(r) < now() - interval '90 days', private.quality_score(r),
         private.link_state(r.booking_url, c.ok, c.fail_count), count(*) over ()
  from private.admin_resources(p) r
  left join public.link_checks c on c.url = r.booking_url
  order by
    case when p->>'sort' = 'oldest' then private.last_refreshed(r) end asc nulls last,
    case when p->>'sort' = 'quality' then private.quality_score(r) end asc,
    case when p->>'sort' = 'recent' then r.updated_at end desc,
    r.name, r.id
  limit least(greatest(p_size, 1), 100) offset (greatest(p_page, 1) - 1) * least(greatest(p_size, 1), 100);
end;
$$;

-- 내보내기용: 모든 칸 (원본 raw 제외) + 품질·갱신·링크. 한 번에 5000건까지, offset으로 이어 받는다
create or replace function public.admin_export_resources(p_token text, p jsonb default '{}', p_offset integer default 0, p_limit integer default 5000)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return query
  select (to_jsonb(r) - 'raw') || jsonb_build_object(
           'quality', private.quality_score(r), 'missing', array_to_string(private.quality_missing(r), ', '),
           'last_refreshed', private.last_refreshed(r), 'link_state', private.link_state(r.booking_url, c.ok, c.fail_count))
  from private.admin_resources(p) r
  left join public.link_checks c on c.url = r.booking_url
  order by r.source, r.sido, r.sigungu, r.name, r.id
  limit least(greatest(p_limit, 1), 5000) offset greatest(p_offset, 0);
end;
$$;

create or replace function public.admin_get_resource(p_token text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.resources;
begin
  perform private.require_admin(p_token);
  select * into r from public.resources where id = p_id;
  if r.id is null then
    return null;
  end if;
  return (to_jsonb(r) - 'raw') || jsonb_build_object(
    'quality', private.quality_score(r),
    'missing', to_jsonb(private.quality_missing(r)),
    'last_refreshed', private.last_refreshed(r),
    'link', (select to_jsonb(c) || jsonb_build_object('state', private.link_state(c.url, c.ok, c.fail_count))
             from public.link_checks c where c.url = r.booking_url),
    'views_30d', (select jsonb_build_object('open', count(*) filter (where e.kind = 'open'), 'booking', count(*) filter (where e.kind = 'booking'))
                  from public.resource_events e where e.resource_id = r.id and e.created_at > now() - interval '30 days'),
    'merged_into_name', (select m.name from public.resources m where m.id = r.merged_into),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('admin', l.admin_email, 'action', l.action, 'note', l.note, 'at', l.created_at)
                                 order by l.created_at desc)
                         from public.admin_actions l where l.target_type = 'resource' and l.target_id = r.id::text), '[]'));
end;
$$;

-- 자원 수정 (보낸 칸만 바꾼다). 수정하면 갱신일이 오늘로 바뀐다
create or replace function public.admin_update_resource(p_token text, p_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  v_keys text[];
begin
  perform private.validate_resource(p);
  select array_agg(k) into v_keys from jsonb_object_keys(p) as k;

  update public.resources r set
    category = case when p ? 'category' then p->>'category' else r.category end,
    name = case when p ? 'name' then btrim(p->>'name') else r.name end,
    class_name = case when p ? 'class_name' then private.txt(p, 'class_name', 200) else r.class_name end,
    address = case when p ? 'address' then private.txt(p, 'address', 300) else r.address end,
    address_detail = case when p ? 'address_detail' then private.txt(p, 'address_detail', 300) else r.address_detail end,
    sido = case when p ? 'sido' then private.txt(p, 'sido', 50) else r.sido end,
    sigungu = case when p ? 'sigungu' then private.txt(p, 'sigungu', 50) else r.sigungu end,
    lat = case when p ? 'lat' then nullif(p->>'lat', '')::double precision else r.lat end,
    lng = case when p ? 'lng' then nullif(p->>'lng', '')::double precision else r.lng end,
    booking_url = case when p ? 'booking_url' then private.txt(p, 'booking_url') else r.booking_url end,
    image_url = case when p ? 'image_url' then private.txt(p, 'image_url') else r.image_url end,
    provider = case when p ? 'provider' then private.txt(p, 'provider', 200) else r.provider end,
    fee = case when p ? 'fee' then private.txt(p, 'fee', 200) else r.fee end,
    is_free = case when p ? 'is_free' then (p->>'is_free')::boolean else r.is_free end,
    open_hours = case when p ? 'open_hours' then private.txt(p, 'open_hours', 300) else r.open_hours end,
    target = case when p ? 'target' then private.txt(p, 'target', 200) else r.target end,
    apply_method = case when p ? 'apply_method' then private.txt(p, 'apply_method', 300) else r.apply_method end,
    contact = case when p ? 'contact' then private.txt(p, 'contact', 100) else r.contact end,
    description = case when p ? 'description' then private.txt(p, 'description', 5000) else r.description end,
    capacity = case when p ? 'capacity' then nullif(p->>'capacity', '')::integer else r.capacity end,
    updated_at = now(), verified_at = now()
  where r.id = p_id;
  if not found then
    raise exception '자원을 찾을 수 없어요.';
  end if;
  perform private.log_action(v_admin, 'resource', p_id::text, 'update', null, jsonb_build_object('fields', v_keys));
end;
$$;

-- 갱신 확인: 내용이 그대로임을 확인했을 때 (갱신일만 오늘로)
create or replace function public.admin_verify_resources(p_token text, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  n integer;
  v_id uuid;
begin
  update public.resources set verified_at = now() where id = any(p_ids);
  get diagnostics n = row_count;
  foreach v_id in array p_ids loop
    perform private.log_action(v_admin, 'resource', v_id::text, 'verify');
  end loop;
  return n;
end;
$$;

-- 표출(approved) ↔ 숨김(hidden)
create or replace function public.admin_set_resources_status(p_token text, p_ids uuid[], p_status text, p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  n integer;
  v_id uuid;
begin
  if p_status not in ('approved', 'hidden') then
    raise exception '바꿀 수 없는 상태예요.';
  end if;
  update public.resources set
    status = p_status,
    hidden_reason = case when p_status = 'hidden' then nullif(btrim(p_reason), '') end,
    merged_into = case when p_status = 'hidden' then merged_into end,
    updated_at = now()
  where id = any(p_ids);
  get diagnostics n = row_count;
  foreach v_id in array p_ids loop
    perform private.log_action(v_admin, 'resource', v_id::text, case when p_status = 'hidden' then 'hide' else 'show' end, nullif(btrim(p_reason), ''));
  end loop;
  return n;
end;
$$;

-- 같은 주소에 좌표가 있는 다른 자원에서 좌표를 빌려 온다 (지오코딩 API 없이)
create or replace function public.admin_guess_coords(p_token text, p_address text)
returns table (lat double precision, lng double precision, matched text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_admin(p_token);
  return query
  select r.lat, r.lng, r.name || ' (' || r.address || ')'
  from public.resources r
  where r.lat is not null and r.address is not null
    and (r.address = btrim(p_address) or r.address operator(extensions.%) btrim(p_address))
  order by (r.address = btrim(p_address)) desc, extensions.similarity(r.address, btrim(p_address)) desc
  limit 1;
end;
$$;

-- ---------- 3) 엑셀 가져오기 ----------
-- 같은 출처 안에서 관리번호(external_id)가 같으면 고치고, 없으면 새로 만든다.
-- 관리번호를 비우면 '이름|주소'로 만든 번호를 써서 같은 파일을 다시 올려도 중복되지 않는다.

create or replace function public.admin_import_resources(p_token text, p_source text, p_rows jsonb, p_label text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  rw jsonb;
  n integer := 0;
  v_inserted integer;
  v_updated integer;
begin
  if p_source not in ('local', 'private') then
    raise exception '지자체 등록 또는 민간 자원만 가져올 수 있어요.';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 2000 then
    raise exception '한 번에 1~2000행까지 가져올 수 있어요.';
  end if;
  for rw in select * from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      if coalesce(rw->>'category', '') = '' or coalesce(btrim(rw->>'name'), '') = '' then
        raise exception '이름과 분류는 꼭 있어야 해요.';
      end if;
      perform private.validate_resource(rw);
    exception when raise_exception then
      raise exception '%행: %', coalesce(rw->>'_row', n::text), sqlerrm;
    end;
  end loop;

  with rows as (
    select x as p from jsonb_array_elements(p_rows) as x
  ),
  saved as (
    insert into public.resources as t
      (source, external_id, category, class_name, name, address, address_detail, sido, sigungu, lat, lng, booking_url,
       image_url, provider, fee, is_free, open_hours, target, apply_method, contact, description, capacity,
       status, data_source, verified_at, updated_at)
    select p_source,
           coalesce(private.txt(p, 'external_id', 100), 'auto-' || md5(lower(btrim(p->>'name')) || '|' || coalesce(btrim(p->>'address'), ''))),
           p->>'category', private.txt(p, 'class_name', 200), btrim(p->>'name'), private.txt(p, 'address', 300),
           private.txt(p, 'address_detail', 300), private.txt(p, 'sido', 50), private.txt(p, 'sigungu', 50),
           nullif(p->>'lat', '')::double precision, nullif(p->>'lng', '')::double precision, private.txt(p, 'booking_url'),
           private.txt(p, 'image_url'), private.txt(p, 'provider', 200), private.txt(p, 'fee', 200), (p->>'is_free')::boolean,
           private.txt(p, 'open_hours', 300), private.txt(p, 'target', 200), private.txt(p, 'apply_method', 300),
           private.txt(p, 'contact', 100), private.txt(p, 'description', 5000), nullif(p->>'capacity', '')::integer,
           'approved', coalesce(nullif(btrim(p_label), ''), '엑셀 가져오기'), now(), now()
    from rows
    on conflict (source, external_id) do update set
      category = excluded.category, class_name = excluded.class_name, name = excluded.name, address = excluded.address,
      address_detail = excluded.address_detail, sido = excluded.sido, sigungu = excluded.sigungu, lat = excluded.lat,
      lng = excluded.lng, booking_url = excluded.booking_url, image_url = excluded.image_url, provider = excluded.provider,
      fee = excluded.fee, is_free = excluded.is_free, open_hours = excluded.open_hours, target = excluded.target,
      apply_method = excluded.apply_method, contact = excluded.contact, description = excluded.description,
      capacity = excluded.capacity, data_source = excluded.data_source, verified_at = now(), updated_at = now()
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted) into v_inserted, v_updated from saved;

  perform private.log_action(v_admin, 'import', p_source, 'import', p_label,
                             jsonb_build_object('inserted', v_inserted, 'updated', v_updated));
  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated);
end;
$$;

-- ---------- 4) 대시보드·검색 수요 ----------

create or replace function public.admin_dashboard(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return jsonb_build_object(
    'applications', (
      select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'status', status, 'n', n)), '[]') from (
        select 'private' as kind, status, count(*) as n from public.submissions group by status
        union all
        select 'agency', status, count(*) from public.agency_applications group by status) x),
    'stale_applications', (
      select coalesce(jsonb_agg(to_jsonb(a)), '[]')
      from public.admin_list_applications(p_token, null, null, null, true, 1, 5) a),
    'top_keywords', (
      select coalesce(jsonb_agg(jsonb_build_object('query', query, 'n', n, 'zero', zero) order by n desc), '[]') from (
        select l.query, count(*) as n, count(*) filter (where l.result_count = 0) as zero
        from public.search_logs l
        where l.created_at > now() - interval '7 days' and l.query is not null and l.query not like '[AI]%'
        group by l.query order by n desc limit 10) x),
    'zero_keywords', (
      select coalesce(jsonb_agg(jsonb_build_object('query', query, 'n', n) order by n desc), '[]') from (
        select l.query, count(*) as n from public.search_logs l
        where l.created_at > now() - interval '30 days' and l.result_count = 0 and l.query is not null
        group by l.query order by n desc limit 8) x),
    'searches', (
      select jsonb_build_object(
        'today', count(*) filter (where l.created_at >= private.kst_today_start()),
        'week', count(*) filter (where l.created_at > now() - interval '7 days'),
        'ai_week', count(*) filter (where l.created_at > now() - interval '7 days' and l.query like '[AI]%'))
      from public.search_logs l where l.created_at > now() - interval '7 days'),
    'resources', (
      select jsonb_build_object(
        'total', count(*) filter (where r.status = 'approved'),
        'hidden', count(*) filter (where r.status = 'hidden'),
        'pending', count(*) filter (where r.status = 'pending'),
        'stale', count(*) filter (where r.status = 'approved' and private.last_refreshed(r) < now() - interval '90 days'),
        'quality_avg', round(avg(private.quality_score(r)) filter (where r.status = 'approved'), 1))
      from public.resources r),
    'links', (
      select jsonb_build_object(
        'dead', count(*) filter (where not c.ok and c.fail_count >= 2),
        'suspect', count(*) filter (where not c.ok and c.fail_count = 1),
        'checked', count(*), 'last_checked_at', max(c.checked_at))
      from public.link_checks c),
    'duplicates_pending', (
      select count(*) from public.duplicate_pairs d
      join public.resources a on a.id = d.a_id join public.resources b on b.id = d.b_id
      where d.status = 'pending' and a.status <> 'hidden' and b.status <> 'hidden'),
    'sync', (
      select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'last_synced_at', s.last_synced_at,
               'last_status', (select r.status from public.sync_runs r where r.source = s.code order by r.id desc limit 1))
             order by s.priority), '[]')
      from public.sources s where s.code in ('eshare', 'seoul', 'opendata'))
  );
end;
$$;

-- 검색 수요 리포트 (p_days일). AI 검색 질문은 '[AI] '로 시작해 따로 센다
create or replace function public.admin_search_report(p_token text, p_days integer default 30)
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
    'days', least(greatest(p_days, 1), 365),
    'totals', (
      select jsonb_build_object(
        'searches', count(*) filter (where l.query not like '[AI]%'),
        'ai', count(*) filter (where l.query like '[AI]%'),
        'zero', count(*) filter (where l.result_count = 0),
        'opens', (select count(*) from public.resource_events e where e.created_at > v_since and e.kind = 'open'),
        'bookings', (select count(*) from public.resource_events e where e.created_at > v_since and e.kind = 'booking'))
      from public.search_logs l where l.created_at > v_since),
    'top_queries', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc), '[]') from (
        select l.query, count(*) as n, round(avg(l.result_count)) as avg_results,
               round(100.0 * count(*) filter (where l.result_count = 0) / count(*)) as zero_pct
        from public.search_logs l
        where l.created_at > v_since and l.query is not null and l.query not like '[AI]%'
        group by l.query order by n desc limit 20) x),
    'zero_queries', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc), '[]') from (
        select regexp_replace(l.query, '^\[AI\] ', '') as query, (l.query like '[AI]%') as ai, count(*) as n,
               max(l.created_at) as last_at, mode() within group (order by l.sido) as sido
        from public.search_logs l
        where l.created_at > v_since and l.result_count = 0 and l.query is not null
        group by 1, 2 order by n desc limit 20) x),
    'ai_questions', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc), '[]') from (
        select regexp_replace(l.query, '^\[AI\] ', '') as query, l.result_count, l.created_at as at
        from public.search_logs l where l.created_at > v_since and l.query like '[AI]%'
        order by l.created_at desc limit 20) x),
    'search_by_region_category', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
        select coalesce(l.sido, '지역 미지정') as sido, coalesce(l.category, 'all') as category, count(*) as n
        from public.search_logs l where l.created_at > v_since and l.query not like '[AI]%'
        group by 1, 2) x),
    'views_by_region_category', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
        select coalesce(r.sido, '지역 미상') as sido, r.category,
               count(*) filter (where e.kind = 'open') as opens, count(*) filter (where e.kind = 'booking') as bookings
        from public.resource_events e join public.resources r on r.id = e.resource_id
        where e.created_at > v_since
        group by 1, 2) x),
    'top_resources', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.opens + x.bookings desc), '[]') from (
        select r.id, r.name, r.source, r.category, r.sido, r.sigungu,
               count(*) filter (where e.kind = 'open') as opens, count(*) filter (where e.kind = 'booking') as bookings
        from public.resource_events e join public.resources r on r.id = e.resource_id
        where e.created_at > v_since
        group by r.id order by count(*) desc limit 20) x),
    'daily', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.day), '[]') from (
        select d::date as day,
               (select count(*) from public.search_logs l
                 where l.created_at >= d and l.created_at < d + interval '1 day') as searches,
               (select count(*) from public.search_logs l
                 where l.created_at >= d and l.created_at < d + interval '1 day' and l.result_count = 0) as zero,
               (select count(*) from public.resource_events e
                 where e.created_at >= d and e.created_at < d + interval '1 day') as views
        from generate_series(date_trunc('day', v_since at time zone 'Asia/Seoul') at time zone 'Asia/Seoul',
                             now(), interval '1 day') as d) x)
  );
end;
$$;

-- ---------- 5) 데이터 품질 ----------
-- p_sido를 주면 그 시·도의 시·군·구별로, 없으면 시·도별로 비교한다 (표출 중인 자원만)
create or replace function public.admin_quality_report(p_token text, p_sido text default null, p_source text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return (
    with q as (
      select r.source, coalesce(r.sido, '지역 미상') as sido, coalesce(r.sigungu, '(시·군·구 미상)') as sigungu,
             private.quality_score(r) as score, private.quality_missing(r) as missing
      from public.resources r
      where r.status = 'approved' and (p_source is null or r.source = p_source)
    ),
    scoped as (
      select *, case when p_sido is null then sido else sigungu end as region from q where p_sido is null or sido = p_sido
    )
    select jsonb_build_object(
      'national', (select jsonb_build_object('n', count(*), 'avg', round(avg(score), 1)) from q),
      'scope', (select jsonb_build_object('n', count(*), 'avg', round(avg(score), 1)) from scoped),
      'regions', (
        select coalesce(jsonb_agg(to_jsonb(x) order by x.avg desc), '[]') from (
          select region, count(*) as n, round(avg(score), 1) as avg,
                 round(100.0 * count(*) filter (where score < 50) / count(*)) as low_pct
          from scoped group by region) x),
      'by_source', (
        select coalesce(jsonb_agg(to_jsonb(x) order by x.avg desc), '[]') from (
          select source, count(*) as n, round(avg(score), 1) as avg from scoped group by source) x),
      'fields', (
        select coalesce(jsonb_agg(jsonb_build_object('field', f.field, 'filled_pct',
                 round(100.0 - 100.0 * (select count(*) from scoped s where f.field = any(s.missing)) / greatest((select count(*) from scoped), 1), 1))
               order by f.ord), '[]')
        from unnest(array['주소', '좌표', '운영기관', '연락처', '운영시간', '요금', '이용대상', '신청방법', '설명', '사진'])
             with ordinality as f(field, ord)),
      'histogram', (
        select coalesce(jsonb_agg(jsonb_build_object('score', score, 'n', n) order by score), '[]') from (
          select score, count(*) as n from scoped group by score) x)
    )
  );
end;
$$;

-- ---------- 6) 링크 점검 현황 ----------

create or replace function public.admin_link_report(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'urls', (select count(distinct r.booking_url) from public.resources r where r.status <> 'hidden' and r.booking_url ~* '^https?://'),
        'checked', count(*), 'ok', count(*) filter (where c.ok),
        'suspect', count(*) filter (where not c.ok and c.fail_count = 1),
        'dead', count(*) filter (where not c.ok and c.fail_count >= 2),
        'checked_24h', count(*) filter (where c.checked_at > now() - interval '24 hours'),
        'last_checked_at', max(c.checked_at))
      from public.link_checks c),
    'by_host', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.dead desc, x.suspect desc), '[]') from (
        select substring(c.url from '^https?://([^/]+)') as host,
               count(*) filter (where not c.ok and c.fail_count >= 2) as dead,
               count(*) filter (where not c.ok and c.fail_count = 1) as suspect, count(*) as checked
        from public.link_checks c group by 1
        having count(*) filter (where not c.ok) > 0
        order by 2 desc, 3 desc limit 15) x),
    'broken', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.fail_count desc, x.checked_at desc), '[]') from (
        select c.url, c.status_code, c.error, c.fail_count, c.checked_at, c.last_ok_at,
               (select count(*) from public.resources r where r.booking_url = c.url and r.status <> 'hidden') as resources,
               (select jsonb_build_object('id', r.id, 'name', r.name, 'source', r.source)
                  from public.resources r where r.booking_url = c.url and r.status <> 'hidden' limit 1) as example
        from public.link_checks c where not c.ok
        order by c.fail_count desc, c.checked_at desc limit 100) x)
  );
end;
$$;

-- ---------- 7) 중복 후보·병합 ----------
-- 공유누리 자원과 지자체·민간·공공데이터·서울시 자원이 같은 시설로 보이는 쌍
--  same_booking : 공유누리 예약 링크가 서울시 예약의 같은 서비스를 가리킴
--  same_address : 주소가 같고 이름이 비슷함
--  near_similar : 300m 안에 이름이 비슷하거나, 1km 안에 이름이 매우 비슷함

create table public.duplicate_pairs (
  id bigint generated always as identity primary key,
  a_id uuid not null references public.resources (id) on delete cascade, -- 지자체·민간·공공데이터·서울시 쪽
  b_id uuid not null references public.resources (id) on delete cascade, -- 공유누리 쪽
  reason text not null check (reason in ('same_booking', 'same_address', 'near_similar')),
  name_sim real,
  distance_m integer,
  status text not null default 'pending' check (status in ('pending', 'merged', 'hidden', 'dismissed')),
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (a_id, b_id)
);
create index duplicate_pairs_status_idx on public.duplicate_pairs (status, id);
alter table public.duplicate_pairs enable row level security; -- 정책 없음: 함수로만

-- 후보 다시 찾기 (이미 처리한 쌍의 결정은 그대로 둔다). 시·도를 주면 그 지역만
create or replace function public.admin_refresh_duplicates(p_token text, p_sido text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  n integer;
begin
  with a as (
    select r.* from public.resources r
    where r.source in ('local', 'private', 'opendata', 'seoul') and r.status <> 'hidden'
      and (p_sido is null or r.sido = p_sido)
  ),
  booking as (
    select a.id as a_id, b.id as b_id, 'same_booking'::text as reason,
           extensions.similarity(a.name, b.name) as sim, private.distance_m(a.lat, a.lng, b.lat, b.lng) as dist
    from a join public.resources b on a.source = 'seoul' and b.source = 'eshare' and b.ref_external_id = a.external_id
    where b.status <> 'hidden'
  ),
  similar_pairs as (
    select a.id as a_id, b.id as b_id,
           case when b.address = a.address then 'same_address' else 'near_similar' end as reason,
           b.sim, private.distance_m(a.lat, a.lng, b.lat, b.lng) as dist, (b.address = a.address) as same_addr
    from a
    cross join lateral (
      select e.id, e.address, e.lat, e.lng, extensions.similarity(a.name, e.name) as sim
      from public.resources e
      where e.source = 'eshare' and e.status <> 'hidden'
        and e.sigungu is not distinct from a.sigungu
        and e.name operator(extensions.%) a.name
      order by extensions.similarity(a.name, e.name) desc
      limit 5
    ) b
  ),
  cand as (
    select a_id, b_id, reason, sim, dist from booking
    union all
    select a_id, b_id, reason, sim, dist from similar_pairs
    where (same_addr and sim >= 0.3) or (sim >= 0.5 and dist <= 300) or (sim >= 0.8 and dist <= 1000)
  ),
  ins as (
    insert into public.duplicate_pairs (a_id, b_id, reason, name_sim, distance_m)
    select distinct on (a_id, b_id) a_id, b_id, reason, sim, dist from cand
    order by a_id, b_id, (reason = 'same_booking') desc
    on conflict (a_id, b_id) do nothing
    returning 1
  )
  select count(*) into n from ins;
  perform private.log_action(v_admin, 'duplicate', p_sido, 'refresh', null, jsonb_build_object('new', n));
  return n;
end;
$$;

create or replace function private.dup_side(r public.resources)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'source', r.source, 'name', r.name, 'category', r.category, 'address', r.address,
    'address_detail', r.address_detail, 'provider', r.provider, 'contact', r.contact, 'booking_url', r.booking_url,
    'lat', r.lat, 'lng', r.lng, 'status', r.status, 'quality', private.quality_score(r), 'sido', r.sido, 'sigungu', r.sigungu);
$$;
revoke all on function private.dup_side(public.resources) from public;

create or replace function public.admin_list_duplicates(p_token text, p_status text default 'pending', p_sido text default null,
                                                        p_page integer default 1, p_size integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_size integer := least(greatest(p_size, 1), 50);
begin
  perform private.require_admin(p_token);
  return (
    with rows as (
      select d.*, a as ra, b as rb
      from public.duplicate_pairs d
      join public.resources a on a.id = d.a_id
      join public.resources b on b.id = d.b_id
      where d.status = coalesce(p_status, 'pending')
        and (p_sido is null or a.sido = p_sido)
        and (d.status <> 'pending' or (a.status <> 'hidden' and b.status <> 'hidden'))
    )
    select jsonb_build_object(
      'total', (select count(*) from rows),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'reason', x.reason, 'name_sim', round(x.name_sim::numeric, 2),
                 'distance_m', x.distance_m, 'status', x.status, 'resolved_by', x.resolved_by, 'resolved_at', x.resolved_at,
                 'a', private.dup_side(x.ra), 'b', private.dup_side(x.rb)) order by x.ord)
        from (select r.*, row_number() over (order by (r.reason = 'same_booking') desc, r.name_sim desc nulls last, r.id) as ord
              from rows r order by ord limit v_size offset (greatest(p_page, 1) - 1) * v_size) x), '[]'))
  );
end;
$$;

-- 처리: keep_a/keep_b(합치기: 남길 쪽의 빈 칸을 다른 쪽 값으로 채우고 다른 쪽은 숨김), hide_a/hide_b(숨기기만), dismiss(다른 시설)
create or replace function public.admin_resolve_duplicate(p_token text, p_id bigint, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := private.require_admin(p_token);
  d public.duplicate_pairs;
  v_keep uuid;
  v_drop uuid;
  o public.resources;
begin
  select * into d from public.duplicate_pairs where id = p_id for update;
  if d.id is null then
    raise exception '중복 후보를 찾을 수 없어요.';
  end if;
  if p_action not in ('keep_a', 'keep_b', 'hide_a', 'hide_b', 'dismiss') then
    raise exception '알 수 없는 처리예요.';
  end if;

  if p_action in ('keep_a', 'keep_b') then
    v_keep := case when p_action = 'keep_a' then d.a_id else d.b_id end;
    v_drop := case when p_action = 'keep_a' then d.b_id else d.a_id end;
    select * into o from public.resources where id = v_drop;
    update public.resources k set
      address = coalesce(nullif(btrim(k.address), ''), o.address),
      address_detail = coalesce(nullif(btrim(k.address_detail), ''), o.address_detail),
      lat = coalesce(k.lat, o.lat), lng = coalesce(k.lng, o.lng),
      provider = coalesce(nullif(btrim(k.provider), ''), o.provider),
      contact = coalesce(nullif(btrim(k.contact), ''), o.contact),
      open_hours = coalesce(nullif(btrim(k.open_hours), ''), o.open_hours),
      fee = coalesce(nullif(btrim(k.fee), ''), o.fee), is_free = coalesce(k.is_free, o.is_free),
      target = coalesce(nullif(btrim(k.target), ''), o.target),
      apply_method = coalesce(nullif(btrim(k.apply_method), ''), o.apply_method),
      booking_url = coalesce(nullif(btrim(k.booking_url), ''), o.booking_url),
      image_url = coalesce(nullif(btrim(k.image_url), ''), o.image_url),
      description = coalesce(nullif(btrim(k.description), ''), o.description),
      capacity = coalesce(k.capacity, o.capacity),
      updated_at = now()
    where k.id = v_keep;
    update public.resources set status = 'hidden', merged_into = v_keep, hidden_reason = '중복 병합', updated_at = now()
    where id = v_drop;
    update public.duplicate_pairs set status = 'merged', resolved_by = v_admin, resolved_at = now() where id = p_id;
    perform private.log_action(v_admin, 'resource', v_drop::text, 'merge', null, jsonb_build_object('into', v_keep, 'pair', p_id));
    perform private.log_action(v_admin, 'resource', v_keep::text, 'merge_keep', null, jsonb_build_object('from', v_drop, 'pair', p_id));
  elsif p_action in ('hide_a', 'hide_b') then
    v_drop := case when p_action = 'hide_a' then d.a_id else d.b_id end;
    update public.resources set status = 'hidden', hidden_reason = '중복', updated_at = now() where id = v_drop;
    update public.duplicate_pairs set status = 'hidden', resolved_by = v_admin, resolved_at = now() where id = p_id;
    perform private.log_action(v_admin, 'resource', v_drop::text, 'hide', '중복', jsonb_build_object('pair', p_id));
  else
    update public.duplicate_pairs set status = 'dismissed', resolved_by = v_admin, resolved_at = now() where id = p_id;
  end if;
  perform private.log_action(v_admin, 'duplicate', p_id::text, p_action);
end;
$$;

-- ---------- 8) 동기화 상태 ----------

create or replace function public.admin_sync_status(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return jsonb_build_object(
    'sources', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'code', s.code, 'name', s.name, 'provider', s.provider, 'homepage', s.homepage,
        'last_synced_at', s.last_synced_at,
        'approved', (select count(*) from public.resources r where r.source = s.code and r.status = 'approved'),
        'hidden', (select count(*) from public.resources r where r.source = s.code and r.status = 'hidden'),
        'newest_synced_at', (select max(r.synced_at) from public.resources r where r.source = s.code),
        'last_run', (select to_jsonb(r) from public.sync_runs r where r.source = s.code order by r.id desc limit 1),
        'failures_7d', (select count(*) from public.sync_runs r where r.source = s.code and r.status = 'failed'
                          and r.finished_at > now() - interval '7 days')
      ) order by s.priority), '[]')
      from public.sources s),
    'runs', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc), '[]')
      from (select * from public.sync_runs order by id desc limit 30) r)
  );
end;
$$;

-- ---------- 권한 ----------

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_list_applications(text, text, text, text, boolean, integer, integer)',
    'public.admin_get_application(text, text, uuid)',
    'public.admin_set_application_status(text, text, uuid, text, text)',
    'public.admin_publish_submission(text, uuid, jsonb)',
    'public.admin_publish_agency(text, uuid, jsonb)',
    'public.admin_list_resources(text, jsonb, integer, integer)',
    'public.admin_export_resources(text, jsonb, integer, integer)',
    'public.admin_get_resource(text, uuid)',
    'public.admin_update_resource(text, uuid, jsonb)',
    'public.admin_verify_resources(text, uuid[])',
    'public.admin_set_resources_status(text, uuid[], text, text)',
    'public.admin_guess_coords(text, text)',
    'public.admin_import_resources(text, text, jsonb, text)',
    'public.admin_dashboard(text)',
    'public.admin_search_report(text, integer)',
    'public.admin_quality_report(text, text, text)',
    'public.admin_link_report(text)',
    'public.admin_refresh_duplicates(text, text)',
    'public.admin_list_duplicates(text, text, text, integer, integer)',
    'public.admin_resolve_duplicate(text, bigint, text)',
    'public.admin_sync_status(text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;

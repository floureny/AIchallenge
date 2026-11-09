-- 나눔터·모음터 공통 분류 (대분류: 기능 / 중분류: 공간·물품·교육·강좌 / 소분류)
--   공간      회의실(meeting) · 강의실·강당(lecture) · 체육시설(sports) · 문화·숙박(culture) · 주차장(parking) · 기타 공간(other)
--   물품      육아용품(baby) · 의류(clothes) · 도서(books) · 공구·생활용품(tools) · 캠핑·레저(camping) · 기타(other)
--   교육·강좌 교육·강좌(education)
-- 공간·교육은 resources.category가 곧 소분류다. 물품(category = goods)은 소분류 칸(sub)이 없어서
-- 이름·세부분류로 소분류를 정해 검색 표(resource_search.sub)에 둔다. 모음터 개인 물품은 세부분류에 분류 이름을 적어 그대로 쓴다.

-- ---------- 1) 물품 소분류 ----------

create or replace function private.goods_label(p_code text)
returns text language sql immutable set search_path = '' as $$
  select case p_code when 'baby' then '육아용품' when 'clothes' then '의류' when 'books' then '도서'
                     when 'tools' then '공구·생활용품' when 'camping' then '캠핑·레저' else '기타' end;
$$;

create or replace function private.goods_sub(p_category text, p_name text, p_class text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_category is distinct from 'goods' then null
    -- 모음터 개인 물품(물품 > 분류 > 품목)과 육아용품 대여 카드(육아용품 > 품목)는 적힌 분류를 그대로
    when coalesce(p_class, '') ~ '^(물품 > )?육아용품' then 'baby'
    when coalesce(p_class, '') ~ '^물품 > 의류' then 'clothes'
    when coalesce(p_class, '') ~ '^물품 > 도서' then 'books'
    when coalesce(p_class, '') ~ '^물품 > 공구·생활용품' then 'tools'
    when coalesce(p_class, '') ~ '^물품 > 캠핑·레저' then 'camping'
    when coalesce(p_class, '') ~ '^물품 > 기타' then 'other'
    -- 공유누리 등은 이름으로 (먼저 맞는 것)
    when t ~ '(육아|유아|아기|영아|신생아|유모차|보행기|카시트|바운서|장난감|젖병|기저귀)' then 'baby'
    when t ~ '(의류|교복|(^|[^측])정장|한복|아동복|패딩|외투|코트|원피스|넥타이|운동복)' then 'clothes'
    when t ~ '(도서|그림책|만화|문제집|학습서|전집|교재|동화)' then 'books'
    when t ~ '(캠핑|텐트|타프|아이스박스|침낭|코펠|버너|랜턴|그늘막|낚시|자전거|등산|레저|킥보드|구명조끼)' then 'camping'
    when t ~ '(공구|드릴|드라이버|렌치|스패너|몽키|망치|해머|톱|펜치|니퍼|플라이어|바이스|사다리|줄자|글루건|실리콘건|타카|그라인더|절단기|커터|가위|삽|펌프|양수기|분무기|소독기|전선릴|용접|압축기|청소기|이사|파티|테이블|의자|생활용품)' then 'tools'
    else 'other'
  end
  from (select coalesce(p_name, '') || ' ' || coalesce(p_class, '') as t) x;
$$;

-- ---------- 2) 검색 표에 소분류 ----------

alter table public.resource_search add column if not exists sub text;

create or replace function private.sync_resource_search()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.resource_search where id = old.id;
    return null;
  end if;
  if new.status <> 'approved' then
    delete from public.resource_search where id = new.id;
    return null;
  end if;
  insert into public.resource_search (id, source, category, sido, sigungu, bookable, name, created_at, haystack, sub)
  values (new.id, new.source, new.category, new.sido, new.sigungu, new.bookable, new.name, new.created_at,
          private.resource_haystack(new), private.goods_sub(new.category, new.name, new.class_name))
  on conflict (id) do update set
    source = excluded.source, category = excluded.category, sido = excluded.sido, sigungu = excluded.sigungu,
    bookable = excluded.bookable, name = excluded.name, created_at = excluded.created_at, haystack = excluded.haystack,
    sub = excluded.sub;
  return null;
end;
$$;

update public.resource_search s set sub = private.goods_sub(r.category, r.name, r.class_name)
from public.resources r where r.id = s.id and r.category = 'goods';

create index if not exists resource_search_sub_idx on public.resource_search (category, sub, source desc, name);
analyze public.resource_search;

-- ---------- 3) 모음터 개인 물품 세부분류: 물품 > 분류 > 품목 ----------
-- 나눔터에 등록할 때의 세부분류 형식을 바꾸고(0018 함수 다시 정의), 이미 등록된 카드도 맞춘다

update public.resources r
set class_name = '물품 > ' || private.goods_label(g.category) || ' > ' || g.item_name, updated_at = now()
from public.personal_goods g
where r.id = g.resource_id;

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
      ('local', 'personal-' || g.receipt_no, 'goods', '물품 > ' || private.goods_label(g.category) || ' > ' || g.item_name,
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

-- ---------- 4) 검색: 중분류(여러 분류)·물품 소분류 조건 ----------
-- p_category는 'meeting' 하나 또는 'meeting,lecture,...'처럼 여러 개(중분류 '공간' 전체)
-- p_sub는 물품 소분류(baby·clothes·books·tools·camping·other)

drop function if exists public.find_resources(text, text, text, text, text, text, integer);

create or replace function public.find_resources(
  p_keyword text default null,
  p_category text default null,
  p_sido text default null,
  p_sigungu text default null,
  p_source text default null,
  p_order text default 'default',
  p_limit integer default 200,
  p_sub text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_where text := 'true';
  v_order text;
  v_word text;
  v_total bigint;
  v_items jsonb;
begin
  foreach v_word in array coalesce(
    (select array_agg(w) from (
      select w from unnest(regexp_split_to_array(lower(regexp_replace(coalesce(p_keyword, ''), '[%_\\]', ' ', 'g')), '\s+')) w
      where w <> '' limit 5) t),
    '{}')
  loop
    v_where := v_where || format(' and s.haystack like %L', '%' || v_word || '%');
  end loop;
  if p_category is not null then
    v_where := v_where || format(' and s.category = any(%L::text[])', string_to_array(replace(p_category, ' ', ''), ','));
  end if;
  if p_sub is not null then v_where := v_where || format(' and s.sub = %L', p_sub); end if;
  if p_source is not null then v_where := v_where || format(' and s.source = %L', p_source); end if;
  if p_sido is not null then v_where := v_where || format(' and s.sido = %L', p_sido); end if;
  if p_sigungu is not null then
    v_where := v_where || format(' and s.sigungu like %L', '%' || regexp_replace(p_sigungu, '[%_\\]', '', 'g') || '%');
  end if;

  v_order := case when p_order = 'bookable'
    then 's.bookable desc nulls last, s.source desc, s.name'
    else 's.source desc, s.name' end;

  execute format('select count(*) from public.resource_search s where %s', v_where) into v_total;

  execute format(
    'select coalesce(jsonb_agg(to_jsonb(r) - ''raw'' || jsonb_build_object(''sub'', o.sub) order by o.ord), ''[]'')
     from (select s.id, s.sub, row_number() over (order by %s) as ord
           from public.resource_search s where %s order by %s limit %s) o
     join public.resources r on r.id = o.id',
    v_order, v_where, v_order, least(greatest(coalesce(p_limit, 200), 1), 500))
  into v_items;

  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

grant execute on function public.find_resources(text, text, text, text, text, text, integer, text) to anon, authenticated;

-- ---------- 5) 모음터 첫 화면: 최근 나눔터에 올라간 모음터 자원 (기관 등록 · 개인 물품) ----------

create or replace function public.recent_gather_resources(p_limit integer default 6)
returns table (id uuid, name text, category text, sub text, source text, address text, sido text, sigungu text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name, r.category, s.sub, r.source, r.address, r.sido, r.sigungu, r.created_at
  from public.resources r
  join public.resource_search s on s.id = r.id
  where r.source = 'private' or (r.source = 'local' and r.external_id like 'personal-%')
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 6), 1), 24);
$$;

grant execute on function public.recent_gather_resources(integer) to anon, authenticated;

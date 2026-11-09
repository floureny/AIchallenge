-- 검색·현황 속도 개선
--
-- 문제
--  1) resources에 RLS(status = 'approved')가 걸려 있어 anon 요청은 ilike 조건의 건수를 크게 잘못 짐작하고
--     트라이그램 인덱스를 쓰지 않는다 → 63MB 표 전체를 훑는다. 캐시가 식으면 anon 제한 3초를 넘겨 실패한다.
--  2) 한국어 두 글자 검색어(텐트·풋살·주차·강당)는 트라이그램(세 글자)을 만들 수 없어 인덱스로 거를 수 없다.
--  3) 공유자원 현황(resource_stats)·최근 등록도 매번 전체를 훑는다.
--
-- 해결
--  - 검색에 쓰는 칸만 담은 좁은 표 public.resource_search (승인된 자원만, 약 15MB)를 트리거로 resources와 맞춘다.
--    세 글자 이상 단어는 트라이그램 인덱스로, 두 글자 단어는 좁은 표를 훑어서(수십 ms) 찾는다.
--  - 검색·현황·최근 등록은 security definer 함수로만 연다 (RLS 짐작 오류를 피하고, 승인 조건은 함수가 직접 건다).

-- ---------- 좁은 검색 표 ----------

create table public.resource_search (
  id uuid primary key references public.resources (id) on delete cascade,
  source text not null,
  category text not null,
  sido text,
  sigungu text,
  bookable boolean,
  name text not null,
  created_at timestamptz not null,
  -- 이름·주소·상세주소·세부분류를 소문자로 이어 붙인 검색용 글
  haystack text not null
);
alter table public.resource_search enable row level security; -- 정책 없음: 함수로만 읽는다

create index resource_search_haystack_trgm_idx on public.resource_search using gin (haystack gin_trgm_ops);
create index resource_search_order_idx on public.resource_search (source desc, name);
create index resource_search_category_idx on public.resource_search (category, source desc, name);
create index resource_search_region_idx on public.resource_search (sido, sigungu);
create index resource_search_recent_idx on public.resource_search (created_at desc) where source <> 'eshare';

create or replace function private.resource_haystack(r public.resources)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(r.name || ' ' || coalesce(r.address, '') || ' ' || coalesce(r.address_detail, '') || ' ' || coalesce(r.class_name, ''));
$$;

-- resources가 바뀌면 좁은 표도 맞춘다 (승인된 자원만 담는다)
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
  insert into public.resource_search (id, source, category, sido, sigungu, bookable, name, created_at, haystack)
  values (new.id, new.source, new.category, new.sido, new.sigungu, new.bookable, new.name, new.created_at,
          private.resource_haystack(new))
  on conflict (id) do update set
    source = excluded.source, category = excluded.category, sido = excluded.sido, sigungu = excluded.sigungu,
    bookable = excluded.bookable, name = excluded.name, created_at = excluded.created_at, haystack = excluded.haystack;
  return null;
end;
$$;

create trigger resources_sync_search
after insert or delete on public.resources
for each row execute function private.sync_resource_search();

-- 동기화는 값이 같아도 모든 칸을 다시 쓰므로, 검색에 쓰는 값이 실제로 바뀐 행만 맞춘다
create trigger resources_sync_search_update
after update on public.resources
for each row
when (
  (old.name, old.address, old.address_detail, old.class_name, old.source, old.category,
   old.sido, old.sigungu, old.bookable, old.status, old.created_at)
  is distinct from
  (new.name, new.address, new.address_detail, new.class_name, new.source, new.category,
   new.sido, new.sigungu, new.bookable, new.status, new.created_at)
)
execute function private.sync_resource_search();

-- 처음 채우기
insert into public.resource_search (id, source, category, sido, sigungu, bookable, name, created_at, haystack)
select r.id, r.source, r.category, r.sido, r.sigungu, r.bookable, r.name, r.created_at, private.resource_haystack(r)
from public.resources r
where r.status = 'approved';

analyze public.resource_search;

-- ---------- 검색 ----------
-- 띄어 쓴 단어가 모두 (이름·주소·상세주소·세부분류 중 어디든) 들어 있는 자원
-- p_order: 'default' = 민간 먼저·이름순 (나눔터), 'bookable' = 지금 신청 가능 먼저 (AI 검색)
-- 돌려주는 값: { total: 전체 건수, items: [resources 행(raw 제외)] }

create or replace function public.find_resources(
  p_keyword text default null,
  p_category text default null,
  p_sido text default null,
  p_sigungu text default null,
  p_source text default null,
  p_order text default 'default',
  p_limit integer default 200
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
  -- LIKE 특수문자는 지우고, 단어는 최대 5개까지
  foreach v_word in array coalesce(
    (select array_agg(w) from (
      select w from unnest(regexp_split_to_array(lower(regexp_replace(coalesce(p_keyword, ''), '[%_\\]', ' ', 'g')), '\s+')) w
      where w <> '' limit 5) t),
    '{}')
  loop
    v_where := v_where || format(' and s.haystack like %L', '%' || v_word || '%');
  end loop;
  if p_category is not null then v_where := v_where || format(' and s.category = %L', p_category); end if;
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
    'select coalesce(jsonb_agg(to_jsonb(r) - ''raw'' order by o.ord), ''[]'')
     from (select s.id, row_number() over (order by %s) as ord
           from public.resource_search s where %s order by %s limit %s) o
     join public.resources r on r.id = o.id',
    v_order, v_where, v_order, least(greatest(coalesce(p_limit, 200), 1), 500))
  into v_items;

  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

grant execute on function public.find_resources(text, text, text, text, text, text, integer) to anon, authenticated;

-- ---------- 공유자원 현황 ----------
-- 이름·반환 형태는 그대로 두고 좁은 표에서 센다 (승인된 자원만)

create or replace function public.resource_stats()
returns table (source text, category text, n bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select s.source, s.category, count(*) from public.resource_search s group by 1, 2;
$$;

grant execute on function public.resource_stats() to anon, authenticated;

-- ---------- 최근 등록 (공유누리 일괄 수집 제외) ----------

create or replace function public.recent_resources(p_limit integer default 6)
returns table (id uuid, name text, category text, source text, address text, sido text, sigungu text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name, r.category, r.source, r.address, r.sido, r.sigungu, r.created_at
  from (select s.id from public.resource_search s
        where s.source <> 'eshare'
        order by s.created_at desc
        limit least(greatest(p_limit, 1), 50)) t
  join public.resources r on r.id = t.id
  order by r.created_at desc;
$$;

grant execute on function public.recent_resources(integer) to anon, authenticated;

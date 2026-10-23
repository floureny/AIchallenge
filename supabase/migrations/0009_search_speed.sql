-- 나눔터 검색 속도 개선 (여러 번 실행해도 된다)
--  1) 검색어가 상세주소(address_detail)도 보므로 그 칸에도 검색용 인덱스
--  2) 목록 정렬(출처 → 이름)용 인덱스: 분류만 골랐을 때 수천 건을 매번 정렬하지 않도록
--  3) 내 주변 검색: 거리 계산·정렬은 id와 거리만으로 하고, 상위 N건만 JSON으로 만든다
--     (전에는 반경 안 모든 자원을 JSON으로 만든 뒤 정렬해 30km 검색이 시간 초과로 실패했다)
--  4) 서울시 자료를 넣은 뒤 통계 갱신 (건수 추정이 틀리지 않도록)

create index if not exists resources_address_detail_trgm_idx
  on public.resources using gin (address_detail extensions.gin_trgm_ops);

create index if not exists resources_category_order_idx on public.resources (category, source desc, name);
create index if not exists resources_order_idx on public.resources (source desc, name);

create or replace function public.nearby_resources(
  p_lat double precision,
  p_lng double precision,
  p_radius_km double precision default 3,
  p_category text default null,
  p_source text default null,
  p_keyword text default null,
  p_limit integer default 200
)
returns setof jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with near as (
    select r.id, d.km
    from public.resources r
    cross join lateral (
      select 6371 * 2 * asin(sqrt(
        power(sin(radians(r.lat - p_lat) / 2), 2) +
        cos(radians(p_lat)) * cos(radians(r.lat)) * power(sin(radians(r.lng - p_lng) / 2), 2)
      )) as km
    ) d
    where r.lat between p_lat - p_radius_km / 111.0 and p_lat + p_radius_km / 111.0
      and r.lng between p_lng - p_radius_km / (111.0 * cos(radians(p_lat)))
                    and p_lng + p_radius_km / (111.0 * cos(radians(p_lat)))
      and d.km <= p_radius_km
      and (p_category is null or r.category = p_category)
      and (p_source is null or r.source = p_source)
      and (p_keyword is null or not exists (
        select 1 from unnest(string_to_array(trim(p_keyword), ' ')) w
        where w <> '' and not (r.name ilike '%' || w || '%' or coalesce(r.address, '') ilike '%' || w || '%')
      ))
    order by d.km
    limit least(p_limit, 500)
  )
  select to_jsonb(r) - 'raw' || jsonb_build_object('distance_km', round(n.km::numeric, 2))
  from near n
  join public.resources r on r.id = n.id
  order by n.km;
$$;

analyze public.resources;

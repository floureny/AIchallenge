-- 내 주변 자원 검색: 위치에서 반경(km) 안의 승인된 자원을 가까운 순으로
-- security invoker라 resources의 RLS(승인된 자원만)가 그대로 적용된다.

create index resources_lat_lng_idx on public.resources (lat, lng);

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
  select to_jsonb(r) - 'raw' || jsonb_build_object('distance_km', round(d.km::numeric, 2))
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
  limit least(p_limit, 500);
$$;

grant execute on function public.nearby_resources(double precision, double precision, double precision, text, text, text, integer)
  to anon, authenticated;

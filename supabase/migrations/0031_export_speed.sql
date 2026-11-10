-- 0031: 관리자 엑셀 내보내기 속도 (2026-11-10)
-- 전체 5.9만 건을 긴 글(설명·원본)까지 통째로 정렬해 디스크로 넘치던 것을, 정렬은 짧은 칸만으로 하고
-- 고른 5,000건만 다시 읽어 만든다. 마지막 쪽 기준 7.8초(관리 키 8초 제한 직전) → 약 1.4초.
create or replace function public.admin_export_resources(p_token text, p jsonb default '{}'::jsonb, p_offset integer default 0, p_limit integer default 5000)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_token);
  return query
  with page as (
    select r.id, r.source, r.sido, r.sigungu, r.name
    from private.admin_resources(p) r
    order by r.source, r.sido, r.sigungu, r.name, r.id
    limit least(greatest(p_limit, 1), 5000) offset greatest(p_offset, 0)
  )
  select (to_jsonb(r) - 'raw') || jsonb_build_object(
           'quality', r.quality, 'missing', array_to_string(r.quality_missing, ', '),
           'last_refreshed', r.last_refreshed, 'link_state', private.link_state(r.booking_url, c.ok, c.fail_count))
  from page pg
  join public.resources r on r.id = pg.id
  left join public.link_checks c on c.url = r.booking_url
  order by pg.source, pg.sido, pg.sigungu, pg.name, pg.id;
end;
$$;

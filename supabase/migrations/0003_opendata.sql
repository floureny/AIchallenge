-- 공공데이터포털 등 파일로 받은 자원(opendata) 등록 + 표준 양식 항목 보강

alter table public.resources drop constraint resources_source_check;
alter table public.resources add constraint resources_source_check
  check (source in ('eshare', 'opendata', 'private'));

alter table public.resources
  add column capacity integer,          -- 수량·주차면수
  add column data_source text,          -- 원본 데이터셋 이름
  add column data_date date;            -- 원본 자료 기준일

-- (광주·전남 통합 시도명은 scripts/lib/region.mjs 수정 후 npm run sync 재실행으로 반영)

create or replace function public.import_opendata_batch(p_token text, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'sync_token') then
    raise exception 'invalid sync token';
  end if;

  with rows as (
    select * from jsonb_to_recordset(p_rows) as r(
      external_id text, category text, name text, address text, address_detail text,
      sido text, sigungu text, lat double precision, lng double precision,
      booking_url text, provider text, fee text, open_hours text, target text,
      apply_method text, contact text, description text, capacity integer,
      status text, data_source text, data_date date, raw jsonb)
  ),
  upserted as (
    insert into public.resources as t
      (source, external_id, category, name, address, address_detail, sido, sigungu, lat, lng,
       booking_url, provider, fee, open_hours, target, apply_method, contact, description,
       capacity, status, data_source, data_date, raw, synced_at, updated_at)
    select 'opendata', external_id, category, name, address, address_detail, sido, sigungu, lat, lng,
           booking_url, provider, fee, open_hours, target, apply_method, contact, description,
           capacity, coalesce(status, 'approved'), data_source, data_date, raw, now(), now()
    from rows
    on conflict (source, external_id) do update set
      category = excluded.category, name = excluded.name, address = excluded.address,
      address_detail = excluded.address_detail, sido = excluded.sido, sigungu = excluded.sigungu,
      lat = excluded.lat, lng = excluded.lng, booking_url = excluded.booking_url,
      provider = excluded.provider, fee = excluded.fee, open_hours = excluded.open_hours,
      target = excluded.target, apply_method = excluded.apply_method, contact = excluded.contact,
      description = excluded.description, capacity = excluded.capacity, status = excluded.status,
      data_source = excluded.data_source, data_date = excluded.data_date, raw = excluded.raw,
      synced_at = now(), updated_at = now()
    returning 1
  )
  select count(*) into n from upserted;
  return n;
end;
$$;

revoke all on function public.import_opendata_batch(text, jsonb) from public;
grant execute on function public.import_opendata_batch(text, jsonb) to anon, authenticated;

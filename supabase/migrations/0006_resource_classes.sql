-- 공유누리 '자원분류목록' API(rsrc/class/list) 연결 준비
-- 승인 전에는 비어 있고, 승인되면 `npm run sync -- classes`로 채운다.

create table public.resource_classes (
  code text primary key,             -- rsrcClsCd (예: 010703)
  name text not null,                -- rsrcClsNm (예: 부설)
  parent_code text,                  -- upRsrcClsCd (예: 010700)
  definition text,                   -- rsrcClsDfin
  type_cd1 text,                     -- rsrcTypeCd1 대분류
  type_cd2 text,                     -- rsrcTypeCd2 중분류
  type_cd3 text,                     -- rsrcTypeCd3 소분류
  use_yn boolean not null default true,
  raw jsonb,
  synced_at timestamptz not null default now()
);

alter table public.resource_classes enable row level security;

create policy "분류 목록은 누구나 조회"
  on public.resource_classes for select
  to anon, authenticated
  using (true);

create or replace function public.sync_resource_classes(p_token text, p_rows jsonb)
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
      code text, name text, parent_code text, definition text,
      type_cd1 text, type_cd2 text, type_cd3 text, use_yn boolean, raw jsonb)
  ),
  upserted as (
    insert into public.resource_classes as t
      (code, name, parent_code, definition, type_cd1, type_cd2, type_cd3, use_yn, raw, synced_at)
    select code, name, parent_code, definition, type_cd1, type_cd2, type_cd3, coalesce(use_yn, true), raw, now()
    from rows
    on conflict (code) do update set
      name = excluded.name, parent_code = excluded.parent_code, definition = excluded.definition,
      type_cd1 = excluded.type_cd1, type_cd2 = excluded.type_cd2, type_cd3 = excluded.type_cd3,
      use_yn = excluded.use_yn, raw = excluded.raw, synced_at = now()
    returning 1
  )
  select count(*) into n from upserted;
  return n;
end;
$$;

revoke all on function public.sync_resource_classes(text, jsonb) from public;
grant execute on function public.sync_resource_classes(text, jsonb) to anon, authenticated;

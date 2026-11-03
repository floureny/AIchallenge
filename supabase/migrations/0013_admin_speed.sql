-- 관리자 함수 속도 개선: 웹 요청(anon)은 3초 제한이 있는데, 자원 5.9만 건마다 품질·갱신일 함수를
-- 따로 부르느라 21초가 걸렸다. 품질 점수·빈 항목·마지막 갱신일을 자원 표에 미리 계산해 두는 칸(stored generated column)으로 만들고,
-- 계산 함수는 그 칸을 읽기만 하게 바꾼다 (SET 구문·security definer를 빼서 쿼리 안으로 펼쳐지게).
-- 칸을 추가하는 동안 resources 표를 잠깐(수십 초 이내) 다시 쓴다.

alter table public.resources
  add column if not exists quality_missing text[] generated always as (array_remove(array[
    case when coalesce(btrim(address), '') = '' then '주소' end,
    case when lat is null or lng is null then '좌표' end,
    case when coalesce(btrim(provider), '') = '' then '운영기관' end,
    case when coalesce(btrim(contact), '') = '' then '연락처' end,
    case when coalesce(btrim(open_hours), '') = '' then '운영시간' end,
    case when coalesce(btrim(fee), '') = '' and is_free is null then '요금' end,
    case when coalesce(btrim(target), '') = '' then '이용대상' end,
    case when coalesce(btrim(booking_url), '') = '' and coalesce(btrim(apply_method), '') = '' then '신청방법' end,
    case when coalesce(btrim(description), '') = '' then '설명' end,
    case when coalesce(btrim(image_url), '') = '' and cardinality(photos) = 0 then '사진' end
  ], null)) stored,
  add column if not exists quality smallint generated always as ((10 - cardinality(array_remove(array[
    case when coalesce(btrim(address), '') = '' then 1 end,
    case when lat is null or lng is null then 1 end,
    case when coalesce(btrim(provider), '') = '' then 1 end,
    case when coalesce(btrim(contact), '') = '' then 1 end,
    case when coalesce(btrim(open_hours), '') = '' then 1 end,
    case when coalesce(btrim(fee), '') = '' and is_free is null then 1 end,
    case when coalesce(btrim(target), '') = '' then 1 end,
    case when coalesce(btrim(booking_url), '') = '' and coalesce(btrim(apply_method), '') = '' then 1 end,
    case when coalesce(btrim(description), '') = '' then 1 end,
    case when coalesce(btrim(image_url), '') = '' and cardinality(photos) = 0 then 1 end
  ], null))) * 10) stored,
  add column if not exists last_refreshed timestamptz generated always as
    (greatest(updated_at, coalesce(synced_at, updated_at), coalesce(verified_at, updated_at))) stored;

create index if not exists resources_last_refreshed_idx on public.resources (last_refreshed);
create index if not exists resources_quality_idx on public.resources (quality);

-- 계산 함수 → 미리 계산한 칸 읽기 (이름은 그대로 두어 0012 함수들을 고치지 않는다)
create or replace function private.last_refreshed(r public.resources)
returns timestamptz language sql immutable as $$ select r.last_refreshed $$;

create or replace function private.quality_missing(r public.resources)
returns text[] language sql immutable as $$ select r.quality_missing $$;

create or replace function private.quality_score(r public.resources)
returns integer language sql immutable as $$ select r.quality::integer $$;

create or replace function private.link_state(p_url text, p_ok boolean, p_fail integer)
returns text
language sql
immutable
as $$
  select case
    when coalesce(btrim(p_url), '') = '' then 'none'
    when p_ok is null then 'unchecked'
    when p_ok then 'ok'
    when p_fail >= 2 then 'dead'
    else 'suspect' end;
$$;

-- 관리자 자원 검색 조건: security definer를 빼서 부르는 쪽 쿼리에 펼쳐지게 (전체 표를 먼저 꺼내지 않도록)
-- 부르는 관리자 함수들이 이미 security definer라 권한은 그대로다.
create or replace function private.admin_resources(p jsonb)
returns setof public.resources
language sql
stable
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
           when 'stale' then r.last_refreshed < now() - interval '90 days'
           when 'dead' then c.ok is false and c.fail_count >= 2
           when 'suspect' then c.ok is false and c.fail_count = 1
           when 'lowq' then r.quality < 50
           when 'nolink' then coalesce(btrim(r.booking_url), '') = ''
           else true end);
$$;
revoke all on function private.admin_resources(jsonb) from public;

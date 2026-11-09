-- 공유누리 동기화 품질: 삭제·종료된 자원 숨김, 다시 나타나면 복구, 예약 주소 정리
--
-- 1) 동기화는 그동안 추가·수정(upsert)만 해서 공유누리에서 삭제·종료된 자원이 계속 남았다 (2026-11-09 기준 약 1.3만 건)
--    → 전체 동기화가 끝나면 이번에 받지 못한 공유누리 자원을 숨긴다 (지우지 않음, hidden_reason으로 구분)
-- 2) 숨겨진 자원이 다음 동기화에 다시 오면 자동으로 다시 공개한다
-- 3) 예약 주소의 앞뒤 공백·탭과 '&amp;'(HTML 기호가 그대로 저장된 것)를 정리한다 → 링크가 엉뚱한 곳으로 가던 문제

-- ---------- 1) 저장: 다시 나타난 자원 복구 + 주소 정리 ----------

create or replace function private.clean_url(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(replace(btrim(p, E' \t\r\n'), '&amp;', '&'), '');
$$;

create or replace function public.sync_eshare_batch(p_token text, p_rows jsonb, p_overwrite boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform private.check_sync_token(p_token);

  with rows as (
    select * from jsonb_to_recordset(p_rows) as r(
      external_id text, category text, name text, zip text, address text, address_detail text,
      sido text, sigungu text, lat double precision, lng double precision,
      booking_url text, image_url text, raw jsonb)
  ),
  upserted as (
    insert into public.resources as t
      (source, external_id, category, name, zip, address, address_detail, sido, sigungu,
       lat, lng, booking_url, image_url, ref_external_id, raw, synced_at, updated_at)
    select 'eshare', external_id, category, name, zip, address, address_detail, sido, sigungu,
           lat, lng, private.clean_url(booking_url), private.clean_url(image_url),
           substring(private.clean_url(booking_url) from 'rsv_svc_id=([A-Za-z0-9]+)'), raw, now(), now()
    from rows
    on conflict (source, external_id) do update set
      category = case when p_overwrite then excluded.category else t.category end,
      name = excluded.name, zip = excluded.zip, address = excluded.address,
      address_detail = excluded.address_detail, sido = excluded.sido, sigungu = excluded.sigungu,
      lat = excluded.lat, lng = excluded.lng, booking_url = excluded.booking_url,
      image_url = excluded.image_url, ref_external_id = excluded.ref_external_id,
      raw = excluded.raw, synced_at = now(), updated_at = now(),
      -- 공유누리 목록에서 빠져 숨겼던 자원이 다시 오면 다시 공개 (관리자가 직접 숨긴 것은 그대로)
      status = case when t.hidden_reason = '공유누리 목록에서 빠짐' then 'approved' else t.status end,
      hidden_reason = case when t.hidden_reason = '공유누리 목록에서 빠짐' then null else t.hidden_reason end
    returning 1
  )
  select count(*) into n from upserted;
  return n;
end;
$$;

-- ---------- 2) 전체 동기화가 끝난 뒤: 이번에 받지 못한 공유누리 자원 숨김 ----------
-- p_started_at: 이번 동기화 시작 시각 (그 뒤로 synced_at이 갱신되지 않은 자원 = 공유누리 목록에 없음)
-- p_seen: 이번에 받은 건수. 너무 적으면(기존의 80% 미만) API 장애로 보고 숨기지 않는다
create or replace function public.sync_eshare_prune(p_token text, p_started_at timestamptz, p_seen integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing integer;
  v_hidden integer;
begin
  perform private.check_sync_token(p_token);
  select count(*) into v_existing from public.resources where source = 'eshare' and status = 'approved';
  if p_seen is null or p_seen < v_existing * 0.8 then
    return jsonb_build_object('skipped', true, 'reason', '받은 건수가 기존의 80% 미만이라 숨기지 않음', 'seen', p_seen, 'existing', v_existing);
  end if;

  update public.resources
  set status = 'hidden', hidden_reason = '공유누리 목록에서 빠짐', updated_at = now()
  where source = 'eshare' and status = 'approved' and synced_at < p_started_at;
  get diagnostics v_hidden = row_count;
  return jsonb_build_object('skipped', false, 'hidden', v_hidden, 'seen', p_seen, 'existing', v_existing);
end;
$$;

revoke all on function public.sync_eshare_prune(text, timestamptz, integer) from public;
grant execute on function public.sync_eshare_prune(text, timestamptz, integer) to anon, authenticated;
revoke all on function private.clean_url(text) from public;

-- ---------- 3) 이미 저장된 예약 주소 정리 (공유누리·서울시) ----------

update public.resources
set booking_url = private.clean_url(booking_url), updated_at = now()
where booking_url is not null and booking_url is distinct from private.clean_url(booking_url);

-- 정리 전 주소로 남은 링크 점검 결과는 지운다 (정리된 주소로 다시 점검)
delete from public.link_checks where url like '%&amp;%' or url ~ E'^[ \t]';

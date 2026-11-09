-- 공유누리 '목록에서 빠진 자원 숨김'을 나눠서 처리 (0026 보완)
-- 2026-11-09 전체 동기화에서 1.2만 건을 한 번에 숨기다 공개 키 3초 제한에 걸렸다.
-- → 한 번에 p_limit건(기본 2,000)씩 숨기고 숨긴 건수를 돌려준다. 동기화 스크립트가 0건이 될 때까지 되풀이한다.
-- 기준도 바꾼다: 기존 건수의 80% (기간이 끝난 강좌가 많으면 정상이어도 걸린다) → 분류마다 95% 이상 받았는지는 스크립트가 확인하고,
--   여기서는 받은 건수가 1만 건 미만이면(API 장애로 보고) 숨기지 않는다.

drop function if exists public.sync_eshare_prune(text, timestamptz, integer);

create function public.sync_eshare_prune(p_token text, p_started_at timestamptz, p_seen integer, p_limit integer default 2000)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hidden integer;
begin
  perform private.check_sync_token(p_token);
  if p_seen is null or p_seen < 10000 then
    return jsonb_build_object('skipped', true, 'reason', '받은 건수가 너무 적어(1만 건 미만) 숨기지 않음', 'seen', p_seen, 'hidden', 0);
  end if;

  update public.resources r
  set status = 'hidden', hidden_reason = '공유누리 목록에서 빠짐', updated_at = now()
  where r.id in (
    select x.id from public.resources x
    where x.source = 'eshare' and x.status = 'approved' and x.synced_at < p_started_at
    limit least(greatest(coalesce(p_limit, 2000), 100), 5000));
  get diagnostics v_hidden = row_count;
  return jsonb_build_object('skipped', false, 'hidden', v_hidden, 'seen', p_seen);
end;
$$;

revoke all on function public.sync_eshare_prune(text, timestamptz, integer, integer) from public;
grant execute on function public.sync_eshare_prune(text, timestamptz, integer, integer) to anon, authenticated;

-- 0034 지난 시간의 예시 빈칸 닫기
--   예시 시간칸(data_kind = 'sample')은 매일 00:10에 14일치를 새로 만든다. 그 뒤 하루가 지나도 지난 시간이 '빈 시간'으로 남아
--   나눔터 화면·AI 검색·Open API가 이미 지난 시간을 안내했다.
--   → 시작 시각이 지난 예시 빈칸을 'closed'로 바꾼다. 10분마다 + 지금 한 번. (실제 자료 live는 건드리지 않는다)

create or replace function public.close_past_sample_slots()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := now() at time zone 'Asia/Seoul';
  n integer;
begin
  update public.resource_slots
  set status = 'closed'
  where data_kind = 'sample'
    and status = 'available'
    and (slot_date < v_now::date or (slot_date = v_now::date and start_time <= v_now::time));
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.close_past_sample_slots() from public, anon, authenticated;

-- 10분마다 (같은 이름이면 일정만 바뀐다)
select cron.schedule('seoul-sports-close-past-slots', '*/10 * * * *', $$select public.close_past_sample_slots()$$);

-- 지금 한 번
select public.close_past_sample_slots() as closed_slots;

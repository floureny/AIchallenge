-- 시연 모드: 시연 영상을 찍는 동안 화면에서 새로 하는 신청·대여를 자동으로 시연 데이터(is_demo)로 둔다
--
-- 켜기:  update private.app_settings set value = 'on'  where key = 'demo_mode';
-- 끄기:  update private.app_settings set value = 'off' where key = 'demo_mode';   ← 실제 운영 전에 꼭 끈다
--
-- 켜져 있으면 (새로 들어오는 행에만 적용)
--  · 인물·개인 물품·기관 신청·육아용품 기부·대여·찾았지만 없었던 수요 기록이 is_demo = true
--    → 이어지는 처리(나눔터 카드·대여 물품·작업 기록)는 0020 트리거가 표시를 이어받고,
--      시연 후 select private.purge_demo_data(); 로 한 번에 지워진다
--  · 같은 접속 위치의 하루 신청 횟수 제한(등록 10건·대여 5건)에 세지 않는다 (ip_hash를 남기지 않음)
--    → 영상을 여러 번 다시 찍어도 막히지 않는다. 보안문자(캡차)와 입력값 검사는 그대로다

insert into private.app_settings (key, value) values ('demo_mode', 'on')
on conflict (key) do update set value = 'on';

create or replace function private.demo_mode_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select value = 'on' from private.app_settings where key = 'demo_mode'), false);
$$;

-- ip_hash가 있는 표 (신청 횟수 제한에 쓰임)
create or replace function private.demo_mode_mark()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.demo_mode_on() then
    new.is_demo := true;
    new.ip_hash := null;
  end if;
  return new;
end;
$$;

-- ip_hash가 없는 표
create or replace function private.demo_mode_mark_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.demo_mode_on() then
    new.is_demo := true;
  end if;
  return new;
end;
$$;

-- 이름 앞의 0_는 0020의 is_demo 이어받기 트리거(baby_rentals_demo)보다 먼저 돌게 하려는 것 (트리거는 이름순)
create trigger "0_demo_mode" before insert on public.personal_goods for each row execute function private.demo_mode_mark();
create trigger "0_demo_mode" before insert on public.submissions for each row execute function private.demo_mode_mark();
create trigger "0_demo_mode" before insert on public.baby_donations for each row execute function private.demo_mode_mark();
create trigger "0_demo_mode" before insert on public.baby_rentals for each row execute function private.demo_mode_mark();
create trigger "0_demo_mode" before insert on private.persons for each row execute function private.demo_mode_mark_only();
create trigger "0_demo_mode" before insert on public.baby_demand_logs for each row execute function private.demo_mode_mark_only();

revoke all on function private.demo_mode_on() from public;
revoke all on function private.demo_mode_mark() from public;
revoke all on function private.demo_mode_mark_only() from public;

-- 관리자 '주소로 좌표 찾기': 같은 주소가 없으면 같은 동 → 같은 구 자원들의 평균 위치를 대략 좌표로 (가상 주소도 지도에 표시)
create or replace function public.admin_guess_coords(p_token text, p_address text)
returns table (lat double precision, lng double precision, matched text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_addr text := btrim(p_address);
  v_gu text := split_part(v_addr, ' ', 1) || ' ' || split_part(v_addr, ' ', 2);
  v_dong text := (regexp_match(v_addr, '(\S+[동읍면가])(\s|$)'))[1];
begin
  perform private.require_admin(p_token);
  return query
  select r.lat, r.lng, r.name || ' (' || r.address || ')'
  from public.resources r
  where r.lat is not null and r.address is not null
    and (r.address = v_addr or r.address operator(extensions.%) v_addr)
  order by (r.address = v_addr) desc, extensions.similarity(r.address, v_addr) desc
  limit 1;
  if found then
    return;
  end if;

  if v_dong is not null then
    return query
    select avg(r.lat), avg(r.lng), v_gu || ' ' || v_dong || ' 평균 위치 (대략, ' || count(*) || '곳 기준)'
    from public.resources r
    where r.lat is not null and r.address like v_gu || '%' and r.address like '%' || v_dong || '%'
    having count(*) > 0;
    if found then
      return;
    end if;
  end if;

  return query
  select avg(r.lat), avg(r.lng), v_gu || ' 평균 위치 (대략, ' || count(*) || '곳 기준)'
  from public.resources r
  where r.lat is not null and r.address like v_gu || '%'
  having count(*) > 0;
end;
$$;

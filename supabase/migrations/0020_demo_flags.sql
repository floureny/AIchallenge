-- 시연용 가상 데이터(목데이터) 구분과 일괄 삭제
--
-- · is_demo 칸으로 시연 데이터를 구분한다. 기본값은 false라 실제 신청·처리는 그대로다.
-- · 시연 데이터도 실제 함수(신청·검수·승인·등록·대여)를 똑같이 거친다. 그 과정에서 새로 생긴 행
--   (나눔터 카드, 대여 물품, 대여, 작업 기록)은 트리거가 부모의 is_demo를 이어받는다.
-- · 시연이 끝나면 SQL Editor에서  select private.purge_demo_data();  한 줄로 지운다.
--   거점(baby_depots)·대여 품목(baby_item_types)·리콜(baby_recalls)은 실제 운영에도 쓰는 기준 정보라 남긴다.

-- ---------- 0) 시험용 신청 정리 ----------
delete from public.submissions where receipt_no = '8FB53A97' and name = '캡차테스트 주차장' and resource_id is null;

-- ---------- 1) 구분 칸 ----------
alter table private.persons         add column if not exists is_demo boolean not null default false;
alter table public.personal_goods   add column if not exists is_demo boolean not null default false;
alter table public.submissions      add column if not exists is_demo boolean not null default false;
alter table public.baby_donations   add column if not exists is_demo boolean not null default false;
alter table public.baby_assets      add column if not exists is_demo boolean not null default false;
alter table public.baby_rentals     add column if not exists is_demo boolean not null default false;
alter table public.baby_demand_logs add column if not exists is_demo boolean not null default false;
alter table public.work_logs        add column if not exists is_demo boolean not null default false;
alter table public.resources        add column if not exists is_demo boolean not null default false;

-- ---------- 2) 0017 육아용품 시연 데이터 표시 ----------
update private.persons set is_demo = true where id::text like '10000000-0000-4000-8000-0000000000%';
update public.baby_donations set is_demo = true where id::text like '20000000-0000-4000-8000-%';
update public.baby_assets set is_demo = true where id::text like '30000000-0000-4000-8000-%';
update public.baby_rentals r set is_demo = true
where exists (select 1 from public.baby_assets a where a.id = r.asset_id and a.is_demo)
   or exists (select 1 from private.persons p where p.id = r.person_id and p.is_demo);
update public.work_logs set is_demo = true where target = 'SEED';
update public.baby_demand_logs set is_demo = true
where question in ('신생아 카시트 빌릴 곳 있어?', '광진구 카시트 대여', '구의동 카시트 빌리고 싶어요', '주니어 카시트 대여되나요',
                   '자양동 신생아 카시트', '아기 카시트 한 달만', '구의동 보행기 빌릴 곳', '보행기 다음 주부터 한 달', '유아 자전거 대여',
                   '젖병 소독기 빌릴 수 있어?', '아기 욕조 대여', '유모차 빌릴 곳', '아기침대 대여');
-- 육아용품 대여 카드는 시연 거점(가칭)의 시연 물품으로 만든 카드
update public.resources set is_demo = true where source = 'local' and external_id like 'baby-%';

-- ---------- 3) 실제 처리로 생긴 행이 시연 표시를 이어받게 ----------

-- 개인 물품·기관 신청이 나눔터에 등록되면 그 카드도 시연 데이터
create or replace function private.demo_follow_resource()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.resource_id is not null and new.is_demo then
    update public.resources set is_demo = true where id = new.resource_id and not is_demo;
  end if;
  return null;
end;
$$;
create trigger personal_goods_demo_resource after insert or update of resource_id on public.personal_goods
  for each row execute function private.demo_follow_resource();
create trigger submissions_demo_resource after insert or update of resource_id on public.submissions
  for each row execute function private.demo_follow_resource();

-- 시연 기부가 승인돼 생긴 대여 물품도 시연 데이터
create or replace function private.demo_follow_asset()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.asset_id is not null and new.is_demo then
    update public.baby_assets set is_demo = true where id = new.asset_id and not is_demo;
  end if;
  return null;
end;
$$;
create trigger baby_donations_demo_asset after insert or update of asset_id on public.baby_donations
  for each row execute function private.demo_follow_asset();

-- 시연 물품을 빌리거나 시연 인물이 빌리면 시연 대여
create or replace function private.demo_mark_rental()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.is_demo := new.is_demo
    or exists (select 1 from public.baby_assets a where a.id = new.asset_id and a.is_demo)
    or exists (select 1 from private.persons p where p.id = new.person_id and p.is_demo);
  return new;
end;
$$;
create trigger baby_rentals_demo before insert on public.baby_rentals
  for each row execute function private.demo_mark_rental();

-- 시연 물품을 다룬 작업 기록은 시연 실적
create or replace function private.demo_mark_work()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.is_demo := new.is_demo or new.target = 'SEED'
    or exists (select 1 from public.baby_donations d where d.receipt_no = new.target and d.is_demo)
    or exists (select 1 from public.personal_goods g where g.receipt_no = new.target and g.is_demo)
    or exists (select 1 from public.baby_assets a where a.asset_no = new.target and a.is_demo)
    or exists (select 1 from public.baby_rentals r where r.rental_no = new.target and r.is_demo);
  return new;
end;
$$;
create trigger work_logs_demo before insert on public.work_logs
  for each row execute function private.demo_mark_work();

revoke all on function private.demo_follow_resource() from public;
revoke all on function private.demo_follow_asset() from public;
revoke all on function private.demo_mark_rental() from public;
revoke all on function private.demo_mark_work() from public;

-- ---------- 4) 일괄 삭제 ----------
-- SQL Editor에서:  select private.purge_demo_data();   (몇 건씩 지웠는지 돌려준다)
create or replace function private.purge_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n jsonb := '{}';
  c bigint;
begin
  -- 대여 → 기부(검수·알림은 함께 지워짐) → 대여 물품 순서 (외래 키)
  delete from public.baby_rentals where is_demo or asset_id in (select id from public.baby_assets where is_demo);
  get diagnostics c = row_count; n := n || jsonb_build_object('baby_rentals', c);
  update public.baby_donations set asset_id = null where not is_demo and asset_id in (select id from public.baby_assets where is_demo);
  delete from public.baby_donations where is_demo;
  get diagnostics c = row_count; n := n || jsonb_build_object('baby_donations', c);
  delete from public.baby_assets where is_demo;  -- 트리거가 육아용품 대여 카드를 다시 맞춘다
  get diagnostics c = row_count; n := n || jsonb_build_object('baby_assets', c);

  -- 개인 물품·기관 신청 → 나눔터 카드
  delete from public.personal_goods where is_demo;
  get diagnostics c = row_count; n := n || jsonb_build_object('personal_goods', c);
  update public.submissions set resource_id = null where is_demo;
  delete from public.submissions where is_demo;
  get diagnostics c = row_count; n := n || jsonb_build_object('submissions', c);
  update public.submissions set resource_id = null where resource_id in (select id from public.resources where is_demo);
  delete from public.resources r
  where r.is_demo
    and not (r.source = 'local' and r.external_id like 'baby-%'
             and exists (select 1 from public.baby_assets x where 'baby-' || x.depot_id || '-' || x.item_type = r.external_id and x.status <> 'retired'));
  get diagnostics c = row_count; n := n || jsonb_build_object('resources', c);

  -- 기록
  delete from public.baby_demand_logs where is_demo;
  get diagnostics c = row_count; n := n || jsonb_build_object('baby_demand_logs', c);
  delete from public.work_logs where is_demo;
  get diagnostics c = row_count; n := n || jsonb_build_object('work_logs', c);

  -- 인물: 실제 데이터가 가리키지 않는 시연 인물만 (알림·열람 기록도 함께)
  delete from public.baby_notices where person_id in (select id from private.persons where is_demo);
  delete from private.person_access_logs l
  where l.person_id in (select id from private.persons where is_demo);
  delete from private.persons p
  where p.is_demo
    and not exists (select 1 from public.baby_donations d where d.person_id = p.id)
    and not exists (select 1 from public.baby_rentals r where r.person_id = p.id)
    and not exists (select 1 from public.personal_goods g where g.person_id = p.id);
  get diagnostics c = row_count; n := n || jsonb_build_object('persons', c);
  return n;
end;
$$;
revoke all on function private.purge_demo_data() from public, anon, authenticated;

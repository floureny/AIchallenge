-- 0030: 세션1 출품 전 화면·데이터 불일치 정리 (2026-11-10)
-- 1) 거점 이름을 범용으로: '서로 장난감도서관 ○○점' → '서로서로 나눔거점 ○○점(가칭)' (텐트·공구·교복도 맡으므로)
-- 2) 안내 문구 조사 오류: '(가칭)로' → '(가칭)에'
-- 3) 서울시·공유누리 자료 이름·장소에 남은 HTML 기호(&middot; 등) 정리 (동기화 스크립트도 함께 고침)
-- 4) 예시 시간대를 만든 뒤 접수 상태가 예약마감·접수종료로 바뀌면 빈 칸을 바로 '예약됨'으로
-- 여러 번 실행해도 결과가 같다.

-- ---------- 1) 거점 이름 ----------
update public.baby_depots set name = '서로서로 나눔거점 구의점(가칭)', org = '광진구 나눔거점 운영센터(가칭)' where id = 'GU';
update public.baby_depots set name = '서로서로 나눔거점 자양점(가칭)', org = '광진구 나눔거점 운영센터(가칭)' where id = 'JY';
update public.baby_depots set name = '서로서로 나눔거점 중곡점(가칭)' where id = 'JG';
update public.baby_assets set manager = '광진구 나눔거점 운영센터(가칭)' where manager = '광진구육아종합지원센터(가칭)';

-- 나눔터에 보이는 대여 자원 이름(… 대여 · 거점 이름)·관리 기관을 새 이름으로
select private.baby_sync_resources();

-- 이미 나간 알림 글의 옛 거점 이름·조사·숫자 표현 맞추기
update public.baby_notices set message = replace(message, '서로 장난감도서관 구의점(가칭)', '서로서로 나눔거점 구의점(가칭)')
  where message like '%서로 장난감도서관 구의점(가칭)%';
update public.baby_notices set message = replace(message, '서로 장난감도서관 자양점(가칭)', '서로서로 나눔거점 자양점(가칭)')
  where message like '%서로 장난감도서관 자양점(가칭)%';
update public.baby_notices set message = replace(message, '서로 육아나눔방 중곡점(가칭)', '서로서로 나눔거점 중곡점(가칭)')
  where message like '%서로 육아나눔방 중곡점(가칭)%';
update public.baby_notices set message = replace(message, '(가칭)로 가져다주시면', '(가칭)에 가져다주시면')
  where message like '%(가칭)로 가져다주시면%';
update public.baby_notices set message = replace(message, '지금 세 번째 가정에서 쓰이고 있어요', '지금 3번째 가정에서 쓰이고 있어요')
  where message like '%지금 세 번째 가정에서 쓰이고 있어요%';

-- ---------- 2) 기부 접수 알림 조사 ----------
create or replace function public.submit_baby_donation(p_token text, p jsonb, p_ip_hash text, p_jti text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid;
  v_id uuid;
  v_receipt text;
  v_type public.baby_item_types;
  v_depot public.baby_depots;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if p_ip_hash is null or p_jti is null then
    raise exception 'invalid request';
  end if;
  if (select count(*) from public.baby_donations where ip_hash = p_ip_hash and created_at >= private.kst_today_start()) >= 10 then
    raise exception 'RATE_LIMIT';
  end if;

  if coalesce(p->>'verified', '') <> 'true' then
    raise exception '본인인증(시연용 가상 인증)을 먼저 해 주세요.';
  end if;
  if char_length(btrim(coalesce(p->>'name', ''))) not between 2 and 20 then
    raise exception '이름을 입력해 주세요.';
  end if;
  if coalesce(p->>'phone', '') !~ '^01[0-9]-?[0-9]{3,4}-?[0-9]{4}$' then
    raise exception '휴대폰 번호를 정확히 입력해 주세요.';
  end if;
  select * into v_type from public.baby_item_types where code = p->>'item_type';
  if v_type.code is null then
    raise exception '기부할 품목을 골라 주세요.';
  end if;
  if coalesce(p->>'condition', '') not in ('상', '중', '하') then
    raise exception '물품 상태를 골라 주세요.';
  end if;
  if coalesce(p->>'made_year', '') <> '' and (p->>'made_year') !~ '^\d{4}$' then
    raise exception '제조연도는 네 자리 숫자로 입력해 주세요.';
  end if;
  select * into v_depot from public.baby_depots where id = p->>'depot_id';
  if v_depot.id is null then
    raise exception '반입·수거 거점을 골라 주세요.';
  end if;
  if coalesce(p->>'delivery', '') not in ('dropoff', 'pickup') then
    raise exception '전달 방식을 골라 주세요.';
  end if;
  if p->>'delivery' = 'pickup' and char_length(btrim(coalesce(p->>'address', ''))) < 5 then
    raise exception '방문 수거 주소를 입력해 주세요.';
  end if;
  if char_length(coalesce(p->>'description', '')) > 1000 then
    raise exception '설명은 1000자 이내로 입력해 주세요.';
  end if;
  if coalesce(p->'consents'->>'privacy', '') <> 'true' then
    raise exception '개인정보 수집·이용에 동의해 주세요.';
  end if;

  insert into private.persons (name, phone, address, consents)
  values (btrim(p->>'name'), p->>'phone', case when p->>'delivery' = 'pickup' then left(btrim(p->>'address'), 200) end,
          coalesce(p->'consents', '{}'))
  returning id into v_person;

  insert into public.baby_donations
    (person_id, item_type, model, made_year, condition, description, photos, delivery, depot_id, pickup_time, ip_hash, captcha_jti)
  values
    (v_person, v_type.code, left(nullif(btrim(p->>'model'), ''), 100), nullif(p->>'made_year', '')::integer, p->>'condition',
     nullif(btrim(p->>'description'), ''), private.valid_photos(p->'photos', 'submissions'), p->>'delivery', v_depot.id,
     case when p->>'delivery' = 'pickup' then left(nullif(btrim(p->>'pickup_time'), ''), 100) end, p_ip_hash, p_jti)
  returning id, receipt_no into v_id, v_receipt;

  perform private.baby_notice(v_person, v_id, null,
    case when p->>'delivery' = 'pickup'
      then '기부 의사가 접수됐어요. ' || v_depot.name || '에서 수거 일정을 잡아 연락드려요.'
      else '기부 의사가 접수됐어요. 14일 안에 ' || v_depot.name || '에 가져다주시면 검수·소독 후 대여 물품으로 등록돼요.' end);
  return v_receipt;
end;
$$;

-- ---------- 3) HTML 기호 정리 ----------
create or replace function private.decode_entities(s text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
    s, '&middot;', '·'), '&#183;', '·'), '&nbsp;', ' '), '&quot;', '"'), '&#39;', ''''), '&apos;', ''''),
    '&lt;', '<'), '&gt;', '>'), '&lsquo;', '‘'), '&rsquo;', '’'), '&amp;', '&');
$$;
revoke all on function private.decode_entities(text) from public;

update public.resources
set name = private.decode_entities(name),
    address = private.decode_entities(address),
    address_detail = private.decode_entities(address_detail),
    updated_at = now()
where source in ('seoul', 'eshare')
  and (name ~ '&(#[0-9]+|[a-z]+);' or address ~ '&(#[0-9]+|[a-z]+);' or address_detail ~ '&(#[0-9]+|[a-z]+);');

-- ---------- 4) 접수 상태가 바뀌면 예시 빈 칸 닫기 ----------
create or replace function private.close_sample_slots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.apply_status, '') <> '접수중' then
    update public.resource_slots set status = 'booked'
    where resource_id = new.id and data_kind = 'sample' and status = 'available';
  end if;
  return new;
end;
$$;
revoke all on function private.close_sample_slots() from public;

drop trigger if exists resources_close_sample_slots on public.resources;
create trigger resources_close_sample_slots
  after update of apply_status on public.resources
  for each row
  when (new.source = 'seoul' and old.apply_status is distinct from new.apply_status)
  execute function private.close_sample_slots();

-- 지금 이미 어긋난 칸도 한 번 정리
update public.resource_slots sl set status = 'booked'
from public.resources r
where r.id = sl.resource_id and sl.data_kind = 'sample' and sl.status = 'available'
  and coalesce(r.apply_status, '') <> '접수중';

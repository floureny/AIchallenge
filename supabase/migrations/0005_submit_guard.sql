-- 모음터 신청 보호: 캡차 확인은 서버(/api/gather)에서, 1일 10건 제한은 DB에서
-- 브라우저가 함수를 직접 부르지 못하도록 서버만 아는 토큰을 요구한다.

alter table public.submissions
  add column ip_hash text,          -- 접속 IP의 HMAC (원문 IP는 저장하지 않음)
  add column captcha_jti text unique; -- 같은 캡차를 두 번 쓰지 못하게

create index submissions_ip_day_idx on public.submissions (ip_hash, created_at);

-- 예전 함수(브라우저에서 직접 호출 가능)는 지우지 않고 실행 권한만 회수
revoke execute on function public.submit_resource(jsonb) from anon, authenticated;

create or replace function public.submit_resource(p_token text, p jsonb, p_ip_hash text, p_jti text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receipt text;
  v_today_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_count integer;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if p_ip_hash is null or p_jti is null then
    raise exception 'invalid request';
  end if;

  -- 같은 접속지(IP)에서 하루(한국시간 0시 기준) 10건까지
  select count(*) into v_count from public.submissions
  where ip_hash = p_ip_hash and created_at >= v_today_start;
  if v_count >= 10 then
    raise exception 'RATE_LIMIT';
  end if;

  if char_length(trim(coalesce(p->>'name', ''))) not between 2 and 100 then
    raise exception '자원 이름은 2~100자로 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'address', ''))) not between 5 and 200 then
    raise exception '주소를 정확히 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'provider', ''))) not between 2 and 100 then
    raise exception '관리주체(기관·단체) 이름을 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'contact', ''))) not between 7 and 50 then
    raise exception '기관 대표 연락처를 입력해 주세요.';
  end if;
  if char_length(coalesce(p->>'description', '')) > 2000 then
    raise exception '설명은 2000자 이내로 입력해 주세요.';
  end if;

  insert into public.submissions
    (category, name, address, address_detail, capacity, open_hours, fee, target, apply_method,
     provider, provider_type, contact, description, ip_hash, captcha_jti)
  values
    (p->>'category', trim(p->>'name'), trim(p->>'address'), nullif(trim(p->>'address_detail'), ''),
     nullif(p->>'capacity', '')::integer,
     left(nullif(trim(p->>'open_hours'), ''), 300), left(nullif(trim(p->>'fee'), ''), 200),
     left(nullif(trim(p->>'target'), ''), 200), left(nullif(trim(p->>'apply_method'), ''), 300),
     trim(p->>'provider'), left(nullif(trim(p->>'provider_type'), ''), 50), trim(p->>'contact'),
     nullif(trim(p->>'description'), ''), p_ip_hash, p_jti)
  returning receipt_no into v_receipt;

  return v_receipt;
end;
$$;

revoke all on function public.submit_resource(text, jsonb, text, text) from public;
grant execute on function public.submit_resource(text, jsonb, text, text) to anon, authenticated;

-- submit_token 값은 마이그레이션 밖에서 넣는다 (.env.local의 SUBMIT_TOKEN과 같게)

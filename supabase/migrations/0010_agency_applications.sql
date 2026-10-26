-- 모음터: 지자체 담당자용 서비스 등록 신청
-- 지자체가 운영하는 주차장·공간·물품 대여(예약) 시스템을 서로서로에 연결해 달라는 신청을 받는다.
-- 신청(submitted) → 검토(reviewing) → 승인(approved) → 등록·표출(published), 반려(rejected) — 민간 신청과 같은 단계

create table public.agency_applications (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  receipt_no text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  status text not null default 'submitted'
    check (status in ('submitted', 'reviewing', 'approved', 'rejected', 'published')),
  sido text not null,
  sigungu text,                       -- 광역자치단체 신청이면 비움
  agency text not null,               -- 기관명 (예: 서울특별시 광진구청)
  department text not null,           -- 담당 부서
  manager_name text not null,         -- 담당자 이름 (비공개, 검토 연락용)
  phone text not null,                -- 업무 전화 (비공개)
  email text not null,                -- 업무 이메일 (비공개)
  official_email boolean generated always as (email ~* '@(korea\.kr|([a-z0-9-]+\.)*go\.kr)$') stored,
  services jsonb not null,            -- [{type, name, url, resource_count, fee, target, description}]
  link_methods text[] not null,       -- link(누리집 링크) / file(자원 목록 파일) / api(Open API·공공데이터)
  api_url text,
  api_note text,
  files jsonb not null default '[]',  -- [{path, name, size}] (비공개 저장소 agency-files)
  memo text,
  review_note text,
  ip_hash text,
  captcha_jti text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index agency_applications_status_idx on public.agency_applications (status, created_at desc);
create index agency_applications_ip_idx on public.agency_applications (ip_hash, created_at);

-- 담당자 연락처가 있으므로 직접 조회는 막고 함수로만 신청·조회한다
alter table public.agency_applications enable row level security;

-- ---------- 자원 목록 파일 (비공개 저장소: 올리기만 가능, 내려받기는 관리자만) ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('agency-files', 'agency-files', false, 10485760, array[
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv'])
on conflict (id) do nothing;

create policy "지자체 자원 목록 파일 업로드"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'agency-files'
    and name ~ '^applications/[0-9a-f-]{36}\.(xlsx|xls|csv)$'
  );

-- ---------- 신청 ----------

create or replace function public.submit_agency_application(p_token text, p jsonb, p_ip_hash text, p_jti text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receipt text;
  v_count integer;
  v_services jsonb := '[]';
  v_methods text[];
  v_files jsonb := '[]';
  s jsonb;
  f jsonb;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if p_ip_hash is null or p_jti is null then
    raise exception 'invalid request';
  end if;

  -- 같은 접속지(IP)에서 하루 5건까지
  select count(*) into v_count from public.agency_applications
  where ip_hash = p_ip_hash and created_at >= private.kst_today_start();
  if v_count >= 5 then
    raise exception 'RATE_LIMIT';
  end if;

  -- 기관·담당자
  if coalesce(p->>'sido', '') = '' then
    raise exception '시·도를 선택해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'agency', ''))) not between 2 and 100 then
    raise exception '기관명을 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'department', ''))) not between 2 and 100 then
    raise exception '담당 부서를 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'manager_name', ''))) not between 2 and 30 then
    raise exception '담당자 이름을 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'phone', ''))) not between 7 and 30 then
    raise exception '업무 전화번호를 입력해 주세요.';
  end if;
  if trim(coalesce(p->>'email', '')) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p->>'email') > 100 then
    raise exception '업무 이메일 주소를 정확히 입력해 주세요.';
  end if;

  -- 등록할 서비스 (1~10개)
  if jsonb_typeof(p->'services') is distinct from 'array' or jsonb_array_length(p->'services') not between 1 and 10 then
    raise exception '등록할 서비스를 1~10개 입력해 주세요.';
  end if;
  for s in select * from jsonb_array_elements(p->'services') loop
    if coalesce(s->>'type', '') not in ('parking', 'space', 'goods', 'other') then
      raise exception '서비스 종류를 선택해 주세요.';
    end if;
    if char_length(trim(coalesce(s->>'name', ''))) not between 2 and 100 then
      raise exception '서비스 이름은 2~100자로 입력해 주세요.';
    end if;
    if trim(coalesce(s->>'url', '')) !~* '^https?://[^\s]+$' or char_length(s->>'url') > 500 then
      raise exception '서비스 누리집 주소는 http:// 또는 https://로 시작하게 입력해 주세요.';
    end if;
    if coalesce(s->>'fee', '') not in ('', 'free', 'paid', 'mixed') then
      raise exception '요금 구분이 올바르지 않아요.';
    end if;
    if char_length(coalesce(s->>'description', '')) > 1000 then
      raise exception '서비스 설명은 1000자 이내로 입력해 주세요.';
    end if;
    v_services := v_services || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'type', s->>'type',
      'name', trim(s->>'name'),
      'url', trim(s->>'url'),
      'resource_count', left(nullif(regexp_replace(coalesce(s->>'resource_count', ''), '[^0-9]', '', 'g'), ''), 7)::integer,
      'fee', nullif(s->>'fee', ''),
      'target', left(nullif(trim(s->>'target'), ''), 200),
      'description', nullif(trim(s->>'description'), ''))));
  end loop;

  -- 연동 방법
  select coalesce(array_agg(distinct x), '{}') into v_methods
  from jsonb_array_elements_text(case when jsonb_typeof(p->'link_methods') = 'array' then p->'link_methods' else '[]' end) as x;
  if cardinality(v_methods) = 0 or exists (select 1 from unnest(v_methods) as x where x not in ('link', 'file', 'api')) then
    raise exception '자원 정보 연동 방법을 하나 이상 선택해 주세요.';
  end if;
  if 'api' = any(v_methods) and trim(coalesce(p->>'api_url', '')) !~* '^https?://[^\s]+$' then
    raise exception 'Open API·데이터셋 주소를 http:// 또는 https://로 시작하게 입력해 주세요.';
  end if;

  -- 자원 목록 파일 (최대 3개, 지정 폴더의 파일만)
  if 'file' = any(v_methods) then
    if jsonb_typeof(p->'files') is distinct from 'array' or jsonb_array_length(p->'files') not between 1 and 3 then
      raise exception '자원 목록 파일을 1~3개 올려 주세요.';
    end if;
    for f in select * from jsonb_array_elements(p->'files') loop
      if coalesce(f->>'path', '') !~ '^applications/[0-9a-f-]{36}\.(xlsx|xls|csv)$' then
        raise exception '파일 정보가 올바르지 않아요.';
      end if;
      v_files := v_files || jsonb_build_array(jsonb_build_object(
        'path', f->>'path', 'name', left(coalesce(f->>'name', ''), 200),
        'size', nullif(regexp_replace(coalesce(f->>'size', ''), '[^0-9]', '', 'g'), '')::bigint));
    end loop;
  end if;

  if char_length(coalesce(p->>'memo', '')) > 2000 or char_length(coalesce(p->>'api_note', '')) > 1000 then
    raise exception '메모는 2000자 이내로 입력해 주세요.';
  end if;

  insert into public.agency_applications
    (sido, sigungu, agency, department, manager_name, phone, email, services, link_methods,
     api_url, api_note, files, memo, ip_hash, captcha_jti)
  values
    (p->>'sido', left(nullif(trim(p->>'sigungu'), ''), 50), trim(p->>'agency'), trim(p->>'department'),
     trim(p->>'manager_name'), trim(p->>'phone'), lower(trim(p->>'email')), v_services, v_methods,
     case when 'api' = any(v_methods) then trim(p->>'api_url') end,
     case when 'api' = any(v_methods) then nullif(trim(p->>'api_note'), '') end,
     v_files, nullif(trim(p->>'memo'), ''), p_ip_hash, p_jti)
  returning receipt_no into v_receipt;

  return v_receipt;
end;
$$;

-- 접수번호로 진행 상황 조회 (담당자 연락처는 내보내지 않음)
create or replace function public.agency_application_status(p_receipt_no text)
returns table (receipt_no text, name text, status text, review_note text, created_at timestamptz, reviewed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.receipt_no, a.agency || ' · 서비스 ' || jsonb_array_length(a.services) || '건', a.status, a.review_note,
         a.created_at, a.reviewed_at
  from public.agency_applications a
  where a.receipt_no = upper(trim(p_receipt_no));
$$;

revoke all on function public.submit_agency_application(text, jsonb, text, text) from public;
revoke all on function public.agency_application_status(text) from public;
grant execute on function public.submit_agency_application(text, jsonb, text, text) to anon, authenticated;
grant execute on function public.agency_application_status(text) to anon, authenticated;

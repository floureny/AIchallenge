-- 모음터 게시판, 바꿈터(물물교환 게시판), 사진 업로드

create extension if not exists pgcrypto with schema extensions;

-- ---------- 사진 ----------

alter table public.submissions
  add column photos text[] not null default '{}',
  add column seq bigint generated always as identity;  -- 게시판 글번호
alter table public.resources add column photos text[] not null default '{}';

-- 사진 저장소: 공개 읽기, 이미지 5MB까지
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uploads', 'uploads', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- 브라우저에서 정해진 폴더·파일명 형식으로만 올릴 수 있다 (덮어쓰기·삭제 불가)
create policy "사진 업로드"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'uploads'
    and name ~ '^(submissions|trades)/[0-9a-f-]{36}\.(jpg|png|webp)$'
  );

-- 신청서·게시글에 붙은 사진 경로 검증 (최대 5장, 지정 폴더의 파일만)
create or replace function private.valid_photos(p jsonb, p_folder text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  arr text[];
begin
  if p is null or jsonb_typeof(p) <> 'array' then
    return '{}';
  end if;
  select coalesce(array_agg(x), '{}') into arr from jsonb_array_elements_text(p) as x;
  if coalesce(array_length(arr, 1), 0) > 5 then
    raise exception '사진은 5장까지 올릴 수 있어요.';
  end if;
  if exists (select 1 from unnest(arr) as x where x !~ ('^' || p_folder || '/[0-9a-f-]{36}\.(jpg|png|webp)$')) then
    raise exception '사진 정보가 올바르지 않아요.';
  end if;
  return arr;
end;
$$;

-- 하루 신청·작성 한도 기준 시각 (한국시간 0시)
create or replace function private.kst_today_start()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
$$;

-- 모음터 신청: 사진 추가 (나머지는 0005와 같음)
create or replace function public.submit_resource(p_token text, p jsonb, p_ip_hash text, p_jti text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receipt text;
  v_count integer;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if p_ip_hash is null or p_jti is null then
    raise exception 'invalid request';
  end if;

  select count(*) into v_count from public.submissions
  where ip_hash = p_ip_hash and created_at >= private.kst_today_start();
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
     provider, provider_type, contact, description, photos, ip_hash, captcha_jti)
  values
    (p->>'category', trim(p->>'name'), trim(p->>'address'), nullif(trim(p->>'address_detail'), ''),
     nullif(p->>'capacity', '')::integer,
     left(nullif(trim(p->>'open_hours'), ''), 300), left(nullif(trim(p->>'fee'), ''), 200),
     left(nullif(trim(p->>'target'), ''), 200), left(nullif(trim(p->>'apply_method'), ''), 300),
     trim(p->>'provider'), left(nullif(trim(p->>'provider_type'), ''), 50), trim(p->>'contact'),
     nullif(trim(p->>'description'), ''), private.valid_photos(p->'photos', 'submissions'), p_ip_hash, p_jti)
  returning receipt_no into v_receipt;

  return v_receipt;
end;
$$;

-- ---------- 모음터 게시판 (연락처·접수번호·IP는 내보내지 않음) ----------

create or replace function public.list_submissions(
  p_status text default null, p_q text default null, p_page integer default 1, p_size integer default 15)
returns table (id uuid, seq bigint, category text, name text, region text, provider text, status text,
               created_at timestamptz, photo text, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.seq, s.category, s.name,
         nullif(trim(split_part(s.address, ' ', 1) || ' ' || split_part(s.address, ' ', 2)), ''),
         s.provider, s.status, s.created_at, s.photos[1], count(*) over ()
  from public.submissions s
  where (p_status is null or s.status = p_status)
    and (p_q is null or s.name ilike '%' || p_q || '%' or s.provider ilike '%' || p_q || '%' or s.address ilike '%' || p_q || '%')
  order by s.seq desc
  limit least(greatest(p_size, 1), 50) offset (greatest(p_page, 1) - 1) * least(greatest(p_size, 1), 50);
$$;

create or replace function public.get_submission(p_id uuid)
returns table (id uuid, seq bigint, category text, name text, address text, address_detail text, capacity integer,
               open_hours text, fee text, target text, apply_method text, provider text, provider_type text,
               description text, photos text[], status text, review_note text, created_at timestamptz, reviewed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.seq, s.category, s.name, s.address, s.address_detail, s.capacity, s.open_hours, s.fee, s.target,
         s.apply_method, s.provider, s.provider_type, s.description, s.photos, s.status, s.review_note,
         s.created_at, s.reviewed_at
  from public.submissions s where s.id = p_id;
$$;

-- ---------- 바꿈터 (물물교환 게시판) ----------

create table public.trade_posts (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  kind text not null check (kind in ('share', 'exchange', 'wanted')),          -- 나눔 / 교환 / 구해요
  category text not null check (category in ('baby', 'clothes', 'books', 'living', 'tools', 'sports', 'digital', 'etc')),
  title text not null check (char_length(title) between 2 and 60),
  body text not null check (char_length(body) between 5 and 3000),
  want_item text check (char_length(want_item) <= 100),                        -- 교환 희망 물품
  sido text not null,
  sigungu text,
  dong text,                                                                     -- 거래 희망 동네
  nickname text not null check (char_length(nickname) between 2 and 20),
  password_hash text not null,
  photos text[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'reserved', 'done')),
  view_count integer not null default 0,
  ip_hash text,
  captcha_jti text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index trade_posts_list_idx on public.trade_posts (created_at desc) where deleted_at is null;
create index trade_posts_ip_idx on public.trade_posts (ip_hash, created_at);

create table public.trade_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.trade_posts (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 20),
  password_hash text not null,
  body text not null check (char_length(body) between 1 and 500),
  ip_hash text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index trade_comments_post_idx on public.trade_comments (post_id, created_at);
create index trade_comments_ip_idx on public.trade_comments (ip_hash, created_at);

-- 직접 조회·수정은 막고 아래 함수로만 (비밀번호 해시·IP를 내보내지 않기 위해)
alter table public.trade_posts enable row level security;
alter table public.trade_comments enable row level security;

create or replace function public.create_trade_post(p_token text, p jsonb, p_ip_hash text, p_jti text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer;
  v_password text := coalesce(p->>'password', '');
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if p_ip_hash is null or p_jti is null then
    raise exception 'invalid request';
  end if;
  select count(*) into v_count from public.trade_posts
  where ip_hash = p_ip_hash and created_at >= private.kst_today_start();
  if v_count >= 10 then
    raise exception 'RATE_LIMIT';
  end if;

  if char_length(trim(coalesce(p->>'title', ''))) not between 2 and 60 then
    raise exception '제목은 2~60자로 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'body', ''))) not between 5 and 3000 then
    raise exception '내용은 5~3000자로 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'nickname', ''))) not between 2 and 20 then
    raise exception '닉네임은 2~20자로 입력해 주세요.';
  end if;
  if char_length(v_password) not between 4 and 30 then
    raise exception '비밀번호는 4자 이상 입력해 주세요.';
  end if;
  if coalesce(p->>'sido', '') = '' then
    raise exception '거래 지역(시·도)을 선택해 주세요.';
  end if;

  insert into public.trade_posts
    (kind, category, title, body, want_item, sido, sigungu, dong, nickname, password_hash, photos, ip_hash, captcha_jti)
  values
    (p->>'kind', p->>'category', trim(p->>'title'), trim(p->>'body'), nullif(trim(p->>'want_item'), ''),
     p->>'sido', nullif(trim(p->>'sigungu'), ''), nullif(trim(p->>'dong'), ''), trim(p->>'nickname'),
     extensions.crypt(v_password, extensions.gen_salt('bf')), private.valid_photos(p->'photos', 'trades'),
     p_ip_hash, p_jti)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.list_trade_posts(
  p_kind text default null, p_category text default null, p_sido text default null, p_q text default null,
  p_open_only boolean default false, p_page integer default 1, p_size integer default 20)
returns table (id uuid, seq bigint, kind text, category text, title text, want_item text, sido text, sigungu text,
               dong text, nickname text, photo text, status text, view_count integer, comment_count bigint,
               created_at timestamptz, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.seq, t.kind, t.category, t.title, t.want_item, t.sido, t.sigungu, t.dong, t.nickname,
         t.photos[1], t.status, t.view_count,
         (select count(*) from public.trade_comments c where c.post_id = t.id and c.deleted_at is null),
         t.created_at, count(*) over ()
  from public.trade_posts t
  where t.deleted_at is null
    and (p_kind is null or t.kind = p_kind)
    and (p_category is null or t.category = p_category)
    and (p_sido is null or t.sido = p_sido)
    and (not p_open_only or t.status <> 'done')
    and (p_q is null or t.title ilike '%' || p_q || '%' or t.body ilike '%' || p_q || '%'
         or t.want_item ilike '%' || p_q || '%' or t.dong ilike '%' || p_q || '%')
  order by t.created_at desc
  limit least(greatest(p_size, 1), 50) offset (greatest(p_page, 1) - 1) * least(greatest(p_size, 1), 50);
$$;

-- 상세 조회 (조회수 1 증가)
create or replace function public.get_trade_post(p_id uuid)
returns table (id uuid, seq bigint, kind text, category text, title text, body text, want_item text, sido text,
               sigungu text, dong text, nickname text, photos text[], status text, view_count integer,
               created_at timestamptz, updated_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  update public.trade_posts t set view_count = t.view_count + 1
  where t.id = p_id and t.deleted_at is null
  returning t.id, t.seq, t.kind, t.category, t.title, t.body, t.want_item, t.sido, t.sigungu, t.dong,
            t.nickname, t.photos, t.status, t.view_count, t.created_at, t.updated_at;
$$;

create or replace function public.set_trade_status(p_id uuid, p_password text, p_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('open', 'reserved', 'done') then
    raise exception '잘못된 상태입니다.';
  end if;
  update public.trade_posts set status = p_status, updated_at = now()
  where id = p_id and deleted_at is null and password_hash = extensions.crypt(coalesce(p_password, ''), password_hash);
  return found;
end;
$$;

create or replace function public.delete_trade_post(p_id uuid, p_password text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.trade_posts set deleted_at = now()
  where id = p_id and deleted_at is null and password_hash = extensions.crypt(coalesce(p_password, ''), password_hash);
  return found;
end;
$$;

create or replace function public.list_trade_comments(p_post_id uuid)
returns table (id uuid, nickname text, body text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.nickname, c.body, c.created_at
  from public.trade_comments c
  where c.post_id = p_post_id and c.deleted_at is null
  order by c.created_at;
$$;

create or replace function public.add_trade_comment(p_token text, p_post_id uuid, p jsonb, p_ip_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer;
begin
  if p_token is null or p_token <> (select value from private.app_settings where key = 'submit_token') then
    raise exception 'invalid submit token';
  end if;
  if not exists (select 1 from public.trade_posts where id = p_post_id and deleted_at is null) then
    raise exception '삭제되었거나 없는 글이에요.';
  end if;
  select count(*) into v_count from public.trade_comments
  where ip_hash = p_ip_hash and created_at >= private.kst_today_start();
  if v_count >= 30 then
    raise exception 'RATE_LIMIT';
  end if;
  if char_length(trim(coalesce(p->>'nickname', ''))) not between 2 and 20 then
    raise exception '닉네임은 2~20자로 입력해 주세요.';
  end if;
  if char_length(coalesce(p->>'password', '')) not between 4 and 30 then
    raise exception '비밀번호는 4자 이상 입력해 주세요.';
  end if;
  if char_length(trim(coalesce(p->>'body', ''))) not between 1 and 500 then
    raise exception '댓글은 1~500자로 입력해 주세요.';
  end if;

  insert into public.trade_comments (post_id, nickname, password_hash, body, ip_hash)
  values (p_post_id, trim(p->>'nickname'), extensions.crypt(p->>'password', extensions.gen_salt('bf')),
          trim(p->>'body'), p_ip_hash)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.delete_trade_comment(p_id uuid, p_password text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.trade_comments set deleted_at = now()
  where id = p_id and deleted_at is null and password_hash = extensions.crypt(coalesce(p_password, ''), password_hash);
  return found;
end;
$$;

revoke all on function public.list_submissions(text, text, integer, integer) from public;
revoke all on function public.get_submission(uuid) from public;
revoke all on function public.create_trade_post(text, jsonb, text, text) from public;
revoke all on function public.list_trade_posts(text, text, text, text, boolean, integer, integer) from public;
revoke all on function public.get_trade_post(uuid) from public;
revoke all on function public.set_trade_status(uuid, text, text) from public;
revoke all on function public.delete_trade_post(uuid, text) from public;
revoke all on function public.list_trade_comments(uuid) from public;
revoke all on function public.add_trade_comment(text, uuid, jsonb, text) from public;
revoke all on function public.delete_trade_comment(uuid, text) from public;

grant execute on function public.list_submissions(text, text, integer, integer) to anon, authenticated;
grant execute on function public.get_submission(uuid) to anon, authenticated;
grant execute on function public.create_trade_post(text, jsonb, text, text) to anon, authenticated;
grant execute on function public.list_trade_posts(text, text, text, text, boolean, integer, integer) to anon, authenticated;
grant execute on function public.get_trade_post(uuid) to anon, authenticated;
grant execute on function public.set_trade_status(uuid, text, text) to anon, authenticated;
grant execute on function public.delete_trade_post(uuid, text) to anon, authenticated;
grant execute on function public.list_trade_comments(uuid) to anon, authenticated;
grant execute on function public.add_trade_comment(text, uuid, jsonb, text) to anon, authenticated;
grant execute on function public.delete_trade_comment(uuid, text) to anon, authenticated;

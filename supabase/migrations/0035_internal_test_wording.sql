-- 0035 '시연용' → '내부 테스트용' 문구 정리 (2026-12-04)
--   공모전(AI 챌린지)이 끝나 가상 데이터·가상 인증 표시를 '내부 테스트용'으로 바꾼다.
--   1) DB 함수 안의 문구 (오류 메시지, 자원 출처 이름 등) 2) 이미 저장된 자료 3) 기본값
--   이전 마이그레이션 파일은 실행 기록이라 그대로 둔다.

-- ---------- 1) 함수 본문: 정의를 읽어 문구만 바꿔 다시 만든다 (권한·소유자는 유지) ----------
do $$
declare
  r record;
begin
  for r in
    select p.oid, p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prokind = 'f'
      and p.prosrc like '%시연용%'
  loop
    execute replace(pg_get_functiondef(r.oid), '시연용', '내부 테스트용');
    raise notice '바꾼 함수: %', r.sig;
  end loop;
end;
$$;

-- ---------- 2) 저장된 자료 ----------
update public.resources
set data_source = replace(data_source, '시연용', '내부 테스트용')
where data_source like '%시연용%';

update private.persons
set verified_via = replace(verified_via, '시연용', '내부 테스트용')
where verified_via like '%시연용%';

update public.baby_notices
set message = replace(message, '시연용', '내부 테스트용')
where message like '%시연용%';

-- ---------- 3) 기본값 ----------
alter table private.persons alter column verified_via set default '내부 테스트용 가상 인증';

-- ---------- 확인: 남은 '시연용' (모두 0이면 끝) ----------
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosrc like '%시연용%') as functions_left,
  (select count(*) from public.resources where data_source like '%시연용%') as resources_left,
  (select count(*) from private.persons where verified_via like '%시연용%') as persons_left,
  (select count(*) from public.baby_notices where message like '%시연용%') as notices_left;

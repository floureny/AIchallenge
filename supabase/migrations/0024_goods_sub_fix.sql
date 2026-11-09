-- 물품 소분류 규칙 보정: '도서관'(예: 공구도서관·장난감도서관)이 도서로 분류되지 않게
create or replace function private.goods_sub(p_category text, p_name text, p_class text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_category is distinct from 'goods' then null
    when coalesce(p_class, '') ~ '^(물품 > )?육아용품' then 'baby'
    when coalesce(p_class, '') ~ '^물품 > 의류' then 'clothes'
    when coalesce(p_class, '') ~ '^물품 > 도서' then 'books'
    when coalesce(p_class, '') ~ '^물품 > 공구·생활용품' then 'tools'
    when coalesce(p_class, '') ~ '^물품 > 캠핑·레저' then 'camping'
    when coalesce(p_class, '') ~ '^물품 > 기타' then 'other'
    when t ~ '(육아|유아|아기|영아|신생아|유모차|보행기|카시트|바운서|장난감|젖병|기저귀)' then 'baby'
    when t ~ '(의류|교복|(^|[^측])정장|한복|아동복|패딩|외투|코트|원피스|넥타이|운동복)' then 'clothes'
    when t ~ '(도서([^관]|$)|그림책|만화|문제집|학습서|전집|교재|동화)' then 'books'
    when t ~ '(캠핑|텐트|타프|아이스박스|침낭|코펠|버너|랜턴|그늘막|낚시|자전거|등산|레저|킥보드|구명조끼)' then 'camping'
    when t ~ '(공구|드릴|드라이버|렌치|스패너|몽키|망치|해머|톱|펜치|니퍼|플라이어|바이스|사다리|줄자|글루건|실리콘건|타카|그라인더|절단기|커터|가위|삽|펌프|양수기|분무기|소독기|전선릴|용접|압축기|청소기|이사|파티|테이블|의자|생활용품)' then 'tools'
    else 'other'
  end
  from (select coalesce(p_name, '') || ' ' || coalesce(p_class, '') as t) x;
$$;

-- 이미 들어 있는 물품 소분류 다시 계산
update public.resource_search s set sub = private.goods_sub(r.category, r.name, r.class_name)
from public.resources r
where r.id = s.id and r.category = 'goods' and s.sub is distinct from private.goods_sub(r.category, r.name, r.class_name);

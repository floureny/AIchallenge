-- 0032: 동기화 마무리(finish_sync) 3초 제한 초과 해결 (2026-11-10)
-- 서울시가 내린 서비스를 resources에서 지울 때, 이 행을 가리키는 다른 표의 칸마다 '가리키는 행이 있는지' 확인한다.
-- resources.merged_into(5.9만 건)에 인덱스가 없어 지우는 행마다 표 전체를 훑어, 8건만 지워도 3초를 넘겼다.
-- 같은 이유로 인덱스가 없던 외래키 칸에 모두 인덱스를 둔다. (여러 번 실행해도 같다)
create index if not exists resources_merged_into_idx on public.resources (merged_into) where merged_into is not null;
create index if not exists duplicate_pairs_b_id_idx on public.duplicate_pairs (b_id);
create index if not exists personal_goods_resource_id_idx on public.personal_goods (resource_id) where resource_id is not null;
create index if not exists submissions_resource_id_idx on public.submissions (resource_id) where resource_id is not null;

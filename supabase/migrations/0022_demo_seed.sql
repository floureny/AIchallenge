-- 모음터 시연용 가상 데이터 (서울 광진구만, 모든 행 is_demo = true → 시연 후 private.purge_demo_data()로 삭제)
-- 0017 육아용품 시드와 같은 규칙: 거점은 가칭(구의 GU · 자양 JY · 중곡 JG), 인물은 가명, 연락처는 가짜 번호, 주소는 가상.
--
-- 분류마다 화면별로 보이게 넣었다:
--   나눔터      등록·표출(published) → 나눔터 카드·통합검색·AI 검색
--   모음터      접수번호로 진행 조회 (반입 대기·검수·반려·기한 만료·이용 횟수)
--   작업자      반입 대기(submitted) · 검수 대기(received)
--   관리자      작업자 합격 → 승인 대기(inspecting + 검수 결과) · 승인 → 등록 대기(approved) · 반려
--
-- 시연 장면에 맞춰 둔 것:
--  · 아기 욕조(반입 대기)·유아 자전거(승인 대기): 0017 '찾았지만 없었던 수요'에 대한 주민 등록
--  · 4인용 돔 텐트(등록): "텐트 빌릴 곳" 검색에 광진구 개인 나눔이 함께 나옴
--  · 아이스박스(등록 후 나눔 종료): 진행 조회에 '표출 중지', 이웃 이용 5회
--  · 전기히터(작업자 불합격 → 담당자가 반려할 차례), 학습만화(기한 만료), 정장(반려)
--  · 기관: 교회 주차장·작은도서관 세미나실(등록), 상가 주차장(검수 7일 넘게 방치), 천막(반려)

-- ---------- 가명 인물 ----------

insert into private.persons (id, name, phone, address, consents, is_demo) values
  ('10000000-0000-4000-8000-000000000101', '강보람', '010-0000-2101', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000102', '노을빛', '010-0000-2102', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000103', '류하은', '010-0000-2103', null, '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000104', '민서준', '010-0000-2104', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000105', '배솔', '010-0000-2105', null, '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000106', '신여름', '010-0000-2106', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000107', '안도윤', '010-0000-2107', null, '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000108', '양지우', '010-0000-2108', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000109', '임하람', '010-0000-2109', '서울특별시 광진구 중곡동 (가상 주소)', '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000110', '조은결', '010-0000-2110', null, '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000111', '천가온', '010-0000-2111', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000112', '하로운', '010-0000-2112', null, '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000113', '홍새벽', '010-0000-2113', null, '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000114', '구슬아', '010-0000-2114', '서울특별시 광진구 자양동 (가상 주소)', '{"privacy": true}', true),
  ('10000000-0000-4000-8000-000000000115', '탁하나', '010-0000-2115', null, '{"privacy": true, "notice": true}', true),
  ('10000000-0000-4000-8000-000000000116', '표이든', '010-0000-2116', null, '{"privacy": true}', true);
-- 캠핑 의자는 0017의 김나눔(유모차 기부자, 10000000-...-001)이 한 번 더 등록한 것

-- ---------- 개인 물품 (분류별) ----------
-- inspection: 작업자 1차 검수 결과 (있으면 담당자 승인 대기)

insert into public.personal_goods (id, receipt_no, person_id, category, item_name, model, made_year, condition, description,
                                   delivery, depot_id, pickup_time, status, expires_at, reject_reason, use_count, inspection,
                                   created_at, updated_at, is_demo) values
  -- 육아용품 (대여 품목 밖)
  ('40000000-0000-4000-8000-000000000001', 'GB1T0Y7', '10000000-0000-4000-8000-000000000101', 'baby', '장난감', '원목 블록 세트 100피스', 2023, '상',
   '모서리 둥근 원목 블록이에요. 상자째 드려요.', 'dropoff', 'GU', null, 'published', now() - interval '40 days', null, 3,
   '{"worker": "worker01", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": "상태 좋음"}',
   now() - interval '54 days', now() - interval '45 days', true),
  ('40000000-0000-4000-8000-000000000002', 'GB2T0Y8', '10000000-0000-4000-8000-000000000102', 'baby', '장난감', '자동차 주차장 놀이세트', 2022, '중',
   '작은 자동차 6대 포함, 엘리베이터 손잡이에 흠집 있어요.', 'dropoff', 'JY', null, 'received', now() + interval '8 days', null, 0, null,
   now() - interval '6 days', now() - interval '1 day', true),
  ('40000000-0000-4000-8000-000000000003', 'GB3B4T9', '10000000-0000-4000-8000-000000000103', 'baby', '아기 욕조', '접이식 아기 욕조', 2024, '상',
   '3개월 썼어요. 배수 마개 정상이에요.', 'dropoff', 'JG', null, 'submitted', now() + interval '13 days', null, 0, null,
   now() - interval '1 day', now() - interval '1 day', true),
  ('40000000-0000-4000-8000-000000000004', 'GB4K7Z1', '10000000-0000-4000-8000-000000000115', 'baby', '기타', '유아 자전거 12인치 (보조바퀴 포함)', 2023, '상',
   '첫째가 1년 탔어요. 브레이크 정상이에요.', 'dropoff', 'GU', null, 'inspecting', now() + interval '7 days', null, 0,
   '{"worker": "worker02", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": "브레이크·체인 정상"}',
   now() - interval '7 days', now() - interval '5 hours', true),
  -- 의류
  ('40000000-0000-4000-8000-000000000005', 'GC1U5F2', '10000000-0000-4000-8000-000000000104', 'clothes', '교복', '자양중 동복 상하의 165', 2023, '상',
   '1년 입었고 드라이클리닝했어요.', 'dropoff', 'JY', null, 'published', now() - interval '25 days', null, 1,
   '{"worker": "worker03", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": null}',
   now() - interval '39 days', now() - interval '30 days', true),
  ('40000000-0000-4000-8000-000000000006', 'GC2K1D3', '10000000-0000-4000-8000-000000000105', 'clothes', '아동복', '아동 겨울 패딩 120 2벌', 2024, '상',
   '한 철 입고 세탁했어요.', 'dropoff', 'GU', null, 'received', now() + interval '11 days', null, 0, null,
   now() - interval '3 days', now() - interval '2 days', true),
  ('40000000-0000-4000-8000-000000000007', 'GC3H2B6', '10000000-0000-4000-8000-000000000114', 'clothes', '기타', '아동 한복 110 (설빔)', 2024, '상',
   '명절에 한 번 입었어요. 방문 수거 부탁드려요.', 'pickup', 'JY', '평일 오후 3~6시', 'submitted', now() + interval '12 days', null, 0, null,
   now() - interval '2 days', now() - interval '2 days', true),
  ('40000000-0000-4000-8000-000000000008', 'GC4S2T4', '10000000-0000-4000-8000-000000000106', 'clothes', '정장', '남성 정장 100 네이비', 2019, '중',
   '면접 때 두 번 입었어요.', 'dropoff', 'JG', null, 'rejected', now() - interval '4 days', '소매 얼룩이 심해요. 세탁 후 다시 신청해 주세요.', 0,
   '{"worker": "worker03", "result": "fail", "checklist": {"parts": true, "working": true, "clean": false, "washed": false}, "note": "소매 얼룩"}',
   now() - interval '18 days', now() - interval '9 days', true),
  -- 도서
  ('40000000-0000-4000-8000-000000000009', 'GD1P2B5', '10000000-0000-4000-8000-000000000107', 'books', '아동도서', '창작 그림책 전집 30권', 2021, '상',
   '낙서 없고 케이스 있어요.', 'dropoff', 'GU', null, 'published', now() - interval '60 days', null, 4,
   '{"worker": "worker01", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": null}',
   now() - interval '74 days', now() - interval '66 days', true),
  ('40000000-0000-4000-8000-000000000010', 'GD2W4K6', '10000000-0000-4000-8000-000000000108', 'books', '학습서', '초등 4학년 문제집 5권 (필기 없음)', 2025, '상',
   '새 학기 전에 사 두고 안 썼어요.', 'dropoff', 'JY', null, 'approved', now() + interval '3 days', null, 0,
   '{"worker": "worker02", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": "필기 없음 확인"}',
   now() - interval '11 days', now() - interval '2 days', true),
  ('40000000-0000-4000-8000-000000000011', 'GD3E8C2', '10000000-0000-4000-8000-000000000116', 'books', '아동도서', '영어 그림책 20권 (CD 포함)', 2022, '상',
   'CD 모두 있어요.', 'dropoff', 'GU', null, 'received', now() + interval '10 days', null, 0, null,
   now() - interval '4 days', now() - interval '20 hours', true),
  ('40000000-0000-4000-8000-000000000012', 'GD4H7C7', '10000000-0000-4000-8000-000000000110', 'books', '만화책', '학습만화 한국사 12권', 2020, '중',
   '표지 모서리가 조금 닳았어요.', 'dropoff', 'JG', null, 'submitted', now() - interval '6 days', null, 0, null,
   now() - interval '20 days', now() - interval '20 days', true),
  -- 공구·생활용품
  ('40000000-0000-4000-8000-000000000013', 'GT1R3L8', '10000000-0000-4000-8000-000000000111', 'tools', '전동드릴', '충전 드릴 12V (비트 세트 포함)', 2022, '상',
   '배터리 2개, 충전기 있어요.', 'dropoff', 'JY', null, 'published', now() - interval '80 days', null, 6,
   '{"worker": "worker02", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": "작동 확인"}',
   now() - interval '94 days', now() - interval '85 days', true),
  ('40000000-0000-4000-8000-000000000014', 'GT2A5D9', '10000000-0000-4000-8000-000000000112', 'tools', '사다리', '3단 접이식 알루미늄 사다리', 2021, '상',
   '이사하면서 남았어요.', 'dropoff', 'GU', null, 'inspecting', now() + interval '6 days', null, 0,
   '{"worker": "worker01", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": "잠금 장치 정상"}',
   now() - interval '8 days', now() - interval '1 day', true),
  ('40000000-0000-4000-8000-000000000015', 'GT3M6P1', '10000000-0000-4000-8000-000000000109', 'tools', '이사·파티용품', '접이식 테이블 1개·의자 4개', 2020, '중',
   '부피가 커서 방문 수거 부탁드려요.', 'pickup', 'JG', '주말 오전 10~12시', 'submitted', now() + interval '12 days', null, 0, null,
   now() - interval '2 days', now() - interval '2 days', true),
  -- 캠핑·레저
  ('40000000-0000-4000-8000-000000000016', 'GK1N2T2', '10000000-0000-4000-8000-000000000113', 'camping', '텐트', '4인용 돔 텐트', 2022, '상',
   '두 번 썼어요. 폴대·팩 모두 있어요.', 'dropoff', 'GU', null, 'published', now() - interval '30 days', null, 2,
   '{"worker": "worker01", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": "폴대·팩 수량 확인"}',
   now() - interval '44 days', now() - interval '35 days', true),
  ('40000000-0000-4000-8000-000000000017', 'GK2C8R3', '10000000-0000-4000-8000-000000000001', 'camping', '캠핑 의자', '캠핑 의자 2개', 2023, '상',
   '접이식, 컵홀더 있어요.', 'dropoff', 'JY', null, 'received', now() + interval '10 days', null, 0, null,
   now() - interval '4 days', now() - interval '1 day', true),
  ('40000000-0000-4000-8000-000000000018', 'GK3I4B4', '10000000-0000-4000-8000-000000000101', 'camping', '아이스박스', '아이스박스 45L', 2021, '중',
   '바퀴 달린 아이스박스예요.', 'dropoff', 'JY', null, 'published', now() - interval '100 days', null, 5,
   '{"worker": "worker03", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": null}',
   now() - interval '114 days', now() - interval '105 days', true),
  ('40000000-0000-4000-8000-000000000019', 'GK4T5L3', '10000000-0000-4000-8000-000000000105', 'camping', '기타', '캠핑 테이블 (롤 테이블)', 2022, '상',
   '가방 포함이에요.', 'dropoff', 'GU', null, 'submitted', now() + interval '13 days', null, 0, null,
   now() - interval '1 day', now() - interval '1 day', true),
  -- 기타
  ('40000000-0000-4000-8000-000000000020', 'GE1S9W5', '10000000-0000-4000-8000-000000000104', 'other', '가정용 재봉틀', '가정용 재봉틀 (발판 포함)', 2018, '중',
   '수선용으로 몇 번 썼어요. 실 몇 개 같이 드려요.', 'dropoff', 'GU', null, 'approved', now() + interval '2 days', null, 0,
   '{"worker": "worker01", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": "바늘 교체함"}',
   now() - interval '12 days', now() - interval '1 day', true),
  ('40000000-0000-4000-8000-000000000021', 'GE2B6G4', '10000000-0000-4000-8000-000000000102', 'other', '보드게임', '가족 보드게임 4종 묶음', 2021, '상',
   '구성품 다 세어 봤어요.', 'dropoff', 'JY', null, 'published', now() - interval '50 days', null, 2,
   '{"worker": "worker02", "result": "pass", "checklist": {"parts": true, "working": true, "clean": true, "washed": true}, "note": "구성품 확인"}',
   now() - interval '64 days', now() - interval '55 days', true),
  ('40000000-0000-4000-8000-000000000022', 'GE3H1R8', '10000000-0000-4000-8000-000000000116', 'other', '전기히터', '전기 히터 (소형)', 2017, '하',
   '겨울에만 썼어요.', 'dropoff', 'JG', null, 'inspecting', now() + interval '5 days', null, 0,
   '{"worker": "worker03", "result": "fail", "checklist": {"parts": true, "working": false, "clean": true, "washed": false}, "note": "전선 피복 벗겨짐 - 안전 문제"}',
   now() - interval '9 days', now() - interval '6 hours', true);

-- 등록·표출된 개인 물품 → 나눔터 카드 (admin_baby_goods_set_status의 표출 형식과 같다)
insert into public.resources (source, external_id, category, class_name, name, address, sido, sigungu, lat, lng, provider, is_free,
                              open_hours, apply_method, contact, description, status, hidden_reason, data_source, verified_at,
                              created_at, updated_at, is_demo)
select 'local', 'personal-' || g.receipt_no, 'goods', '개인 등록 물품 > ' || g.item_name,
       '[나눔] ' || g.item_name || coalesce(' ' || g.model, '') || ' · ' || d.name, d.address, d.sido, d.sigungu, d.lat, d.lng, d.org, true,
       d.open_hours, '거점에 문의', d.contact, concat_ws(' · ', '상태 ' || g.condition, g.description),
       case when g.receipt_no = 'GK3I4B4' then 'hidden' else 'approved' end,
       case when g.receipt_no = 'GK3I4B4' then '개인 물품 나눔 종료' end,
       '서로서로 모음터 개인 등록 (시연용 가상 데이터)', g.updated_at, g.updated_at, g.updated_at, true
from public.personal_goods g
join public.baby_depots d on d.id = g.depot_id
where g.is_demo and g.status = 'published';

update public.personal_goods g set resource_id = r.id
from public.resources r
where g.is_demo and r.source = 'local' and r.external_id = 'personal-' || g.receipt_no and g.resource_id is null;

-- ---------- 기관 자원 등록 ----------

insert into public.submissions (id, receipt_no, status, category, name, address, address_detail, capacity, open_hours, fee, target,
                                apply_method, provider, provider_type, contact, description, review_note, created_at, updated_at,
                                reviewed_at, is_demo) values
  ('50000000-0000-4000-8000-000000000001', 'S7J2A101', 'published', 'parking', '자양 서로교회 주차장 평일 개방(가칭)',
   '서울특별시 광진구 자양동 (가상 주소)', '본당 뒤편 주차장', 24, '월~금 09:00~18:00', '무료', '광진구민 누구나',
   '전화 문의 후 이용', '자양 서로교회(가칭)', '종교시설', '02-000-0201', '평일 낮에는 비어 있어 이웃에게 개방해요. 주일(일요일)은 이용할 수 없어요.',
   null, now() - interval '50 days', now() - interval '40 days', now() - interval '44 days', true),
  ('50000000-0000-4000-8000-000000000002', 'S3L6F106', 'published', 'meeting', '광장동 서로작은도서관 세미나실(가칭)',
   '서울특별시 광진구 광장동 (가상 주소)', '2층 세미나실', 16, '화~토 10:00~18:00', '무료', '광진구 주민 모임·동아리',
   '도서관 방문 또는 전화 예약', '광장동 서로작은도서관(가칭)', '공공·비영리', '02-000-0206', '빔프로젝터·화이트보드가 있어요. 음식물 반입은 안 돼요.',
   null, now() - interval '35 days', now() - interval '28 days', now() - interval '30 days', true),
  ('50000000-0000-4000-8000-000000000003', 'S4K9B102', 'approved', 'meeting', '구의 나눔아파트 작은도서관 세미나실(가칭)',
   '서울특별시 광진구 구의동 (가상 주소)', '관리동 2층', 12, '화~토 10:00~17:00', '무료', '광진구 주민 모임',
   '관리사무소 방문 예약', '구의 나눔아파트 관리사무소(가칭)', '공동주택', '02-000-0202', '빔프로젝터와 화이트보드가 있어요.',
   '입주자대표회의 개방 동의서 확인', now() - interval '9 days', now() - interval '2 days', now() - interval '2 days', true),
  ('50000000-0000-4000-8000-000000000004', 'S2M5C103', 'reviewing', 'parking', '중곡 서로상가 주차장 야간 개방(가칭)',
   '서울특별시 광진구 중곡동 (가상 주소)', '상가 지하 1층', 30, '매일 20:00~다음날 08:00', '1시간 500원', '인근 주민',
   '현장 무인 정산', '중곡 서로상가 번영회(가칭)', '상가', '02-000-0203', '야간 거주자 주차난 해소를 위해 개방하려고 해요.',
   null, now() - interval '16 days', now() - interval '10 days', null, true),
  ('50000000-0000-4000-8000-000000000005', 'S8P3D104', 'submitted', 'culture', '광진 서로고등학교 강당 주말 개방(가칭)',
   '서울특별시 광진구 광장동 (가상 주소)', '체육관동 1층', 200, '토~일 09:00~18:00', '무료', '광진구 주민 단체',
   '행정실 공문 접수', '광진 서로고등학교(가칭)', '학교', '02-000-0204', '주말 주민 행사용으로 강당을 열어요.',
   null, now() - interval '1 day', now() - interval '1 day', null, true),
  ('50000000-0000-4000-8000-000000000006', 'S5R7E105', 'rejected', 'goods', '행사용 천막·테이블 대여',
   '서울특별시 광진구 자양동 (가상 주소)', null, 10, '평일 09:00~18:00', '무료', '광진구 주민 단체',
   '주민센터 방문 신청', '자양4동 주민자치회(가칭)', '주민단체', '02-000-0205', '천막 5동, 테이블 10개를 빌려 드려요.',
   '보관 장소와 수량을 확인할 수 없어 반려했어요. 보관 위치를 적어 다시 신청해 주세요.', now() - interval '25 days', now() - interval '20 days',
   now() - interval '20 days', true);

-- 등록·표출된 기관 신청 → 나눔터 카드 (admin_publish_submission과 같은 형식, 좌표는 동 중심 근사)
insert into public.resources (source, external_id, category, name, address, address_detail, sido, sigungu, lat, lng, provider, fee, is_free,
                              open_hours, target, apply_method, contact, description, capacity, status, application_id, data_source,
                              verified_at, created_at, updated_at, is_demo)
select 'private', 'sub-' || s.seq, s.category, s.name, s.address, s.address_detail, '서울특별시', '광진구', c.lat, c.lng,
       s.provider, s.fee, s.fee = '무료', s.open_hours, s.target, s.apply_method, s.contact, s.description, s.capacity,
       'approved', s.id, '서로서로 모음터 기관 등록 (시연용 가상 데이터)', s.updated_at, s.updated_at, s.updated_at, true
from public.submissions s
join (values ('50000000-0000-4000-8000-000000000001'::uuid, 37.5340, 127.0820),
             ('50000000-0000-4000-8000-000000000002'::uuid, 37.5450, 127.1030)) as c(id, lat, lng) on c.id = s.id;

update public.submissions s set resource_id = r.id
from public.resources r
where s.is_demo and s.status = 'published' and r.source = 'private' and r.external_id = 'sub-' || s.seq and s.resource_id is null;

-- ---------- 작업 기록 (개인 물품 반입·검수 실적, 최근 2주) ----------

insert into public.work_logs (worker, task, target, created_at, is_demo)
select g.inspection->>'worker', t.task, g.receipt_no, g.updated_at - t.ago, true
from public.personal_goods g
cross join (values ('receive', interval '2 days'), ('inspect', interval '1 hour')) as t(task, ago)
where g.is_demo and g.inspection is not null and g.updated_at > now() - interval '14 days';

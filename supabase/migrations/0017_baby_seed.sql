-- 육아용품 모음터 시연용 가상 데이터 (광진구, 거점은 가칭·인물은 가명·연락처는 가짜 번호)
-- 시연 장면에 맞춰 둔 것:
--  · 보행기: 구의점 0/1(재고 없음) · 자양점 2/2  → "보행기 빌릴 곳"에서 재고 있는 곳과 없는 곳이 함께 보임
--  · 카시트: 접수 품목이지만 보유 물품 없음 → 나눔터·AI 검색에 안 나오고 '찾았지만 없음'으로 기록
--  · 김나눔의 유모차 기부(GU-STR-001)는 세 가정에서 쓰였음 → 기부자 알림
--  · 기부 접수함: 반입 대기 2 · 검수 대기 1 · 승인 대기 1 · 불합격 1

-- ---------- 기준 정보 ----------

insert into public.baby_depots (id, name, org, owner, sido, sigungu, address, lat, lng, open_hours, contact, sort) values
  ('GU', '서로 장난감도서관 구의점(가칭)', '광진구육아종합지원센터(가칭)', '서울특별시 광진구', '서울특별시', '광진구',
   '서울특별시 광진구 구의동 (가칭 거점)', 37.5432, 127.0866, '화~토 10:00~18:00', '02-000-0101', 1),
  ('JY', '서로 장난감도서관 자양점(가칭)', '광진구육아종합지원센터(가칭)', '서울특별시 광진구', '서울특별시', '광진구',
   '서울특별시 광진구 자양동 (가칭 거점)', 37.5346, 127.0817, '화~토 10:00~18:00', '02-000-0102', 2),
  ('JG', '서로 육아나눔방 중곡점(가칭)', '중곡동 주민센터(가칭)', '서울특별시 광진구', '서울특별시', '광진구',
   '서울특별시 광진구 중곡동 (가칭 거점)', 37.5602, 127.0796, '평일 09:00~18:00', '02-000-0103', 3);

insert into public.baby_item_types (code, name, icon, rental_days, extend_days, per_person, needs_check, accept_note, sort) values
  ('STR', '유모차', '👶', 60, 30, 1, false, '바퀴·브레이크·안전벨트가 정상이고 접이 잠금이 되는 것', 1),
  ('BED', '아기침대', '🛏️', 90, 30, 1, false, '난간·나사·매트 받침 등 부품이 모두 있는 것', 2),
  ('WLK', '보행기', '🚼', 60, 30, 1, false, '바퀴·높이 조절·정지 장치가 정상인 것', 3),
  ('BNC', '바운서', '🎠', 60, 30, 1, false, '안전벨트·받침대가 정상이고 천을 분리 세탁할 수 있는 것', 4),
  ('CHR', '아기식탁의자', '🍽️', 90, 30, 1, false, '안전벨트·식판이 있고 흔들림이 없는 것', 5),
  ('CRR', '아기띠', '🎒', 60, 30, 1, false, '버클·어깨끈·허리벨트에 손상이 없는 것', 6),
  ('CST', '카시트', '🚗', 60, 30, 1, true, '사고 이력이 없고 제조 후 6년이 지나지 않은 것 (담당자 최종 확인 필수)', 7);

insert into public.baby_recalls (item_type, model_pattern, title, recall_date, action) values
  ('STR', '스윙라이트', '스윙라이트 2021년형 접이 잠금장치 풀림 (모의 리콜)', '2024-05-10', '잠금 부품 무상 교체 후 사용'),
  ('BED', '드림베드', '드림베드 A형 난간 간격 기준 초과 (모의 리콜)', '2023-11-02', '사용 중지·회수'),
  ('CST', '세이프맥스', '세이프맥스 2018 버클 강도 미달 (모의 리콜)', '2022-08-19', '사용 중지·회수'),
  ('WLK', '해피워커', '해피워커 W2 바퀴 고정 불량 (모의 리콜)', '2025-03-15', '바퀴 교체 후 사용');

-- ---------- 가명 인물 (시연용 가상 인증) ----------

insert into private.persons (id, name, phone, address, consents) values
  ('10000000-0000-4000-8000-000000000001', '김나눔', '010-0000-1001', null, '{"privacy": true, "notice": true}'),
  ('10000000-0000-4000-8000-000000000002', '이빌림', '010-0000-1002', null, '{"privacy": true, "eligibility": true}'),
  ('10000000-0000-4000-8000-000000000003', '박도담', '010-0000-1003', null, '{"privacy": true, "eligibility": true}'),
  ('10000000-0000-4000-8000-000000000004', '최하늘', '010-0000-1004', null, '{"privacy": true, "eligibility": true}'),
  ('10000000-0000-4000-8000-000000000005', '정봄', '010-0000-1005', null, '{"privacy": true, "eligibility": true}'),
  ('10000000-0000-4000-8000-000000000006', '한가람', '010-0000-1006', null, '{"privacy": true, "eligibility": true}'),
  ('10000000-0000-4000-8000-000000000007', '오기부', '010-0000-1007', null, '{"privacy": true}'),
  ('10000000-0000-4000-8000-000000000008', '윤아름', '010-0000-1008', '서울특별시 광진구 자양동 (가상 주소)', '{"privacy": true}'),
  ('10000000-0000-4000-8000-000000000009', '서다온', '010-0000-1009', null, '{"privacy": true}'),
  ('10000000-0000-4000-8000-000000000010', '장마루', '010-0000-1010', null, '{"privacy": true}'),
  ('10000000-0000-4000-8000-000000000011', '문새봄', '010-0000-1011', null, '{"privacy": true}');

-- ---------- 기부 (단계마다 한두 건) ----------

insert into public.baby_donations (id, receipt_no, person_id, item_type, model, made_year, condition, description, delivery, depot_id,
                                   pickup_time, status, expires_at, reject_kind, reject_reason, created_at, updated_at) values
  -- 지난 기부: 합격 → GU-STR-001
  ('20000000-0000-4000-8000-000000000001', 'D3A7K21', '10000000-0000-4000-8000-000000000001', 'STR', '휴대용 유모차 라이트폴드', 2022, '상',
   '2년 썼어요. 바퀴·브레이크 모두 괜찮아요.', 'dropoff', 'GU', null, 'passed', now() - interval '120 days', null, null,
   now() - interval '134 days', now() - interval '130 days'),
  -- 반입 대기 (거점 반입)
  ('20000000-0000-4000-8000-000000000002', 'D5B2M88', '10000000-0000-4000-8000-000000000007', 'WLK', '해피워커 W3', 2023, '상',
   '1년 정도 썼고 바퀴 소리 없어요.', 'dropoff', 'GU', null, 'submitted', now() + interval '12 days', null, null,
   now() - interval '2 days', now() - interval '2 days'),
  -- 반입 대기 (방문 수거)
  ('20000000-0000-4000-8000-000000000003', 'D9C4P13', '10000000-0000-4000-8000-000000000008', 'CRR', '힙시트 아기띠 컴포트', 2024, '중',
   '어깨끈에 보풀이 조금 있어요.', 'pickup', 'JY', '평일 오후 2~5시', 'submitted', now() + interval '13 days', null, null,
   now() - interval '1 day', now() - interval '1 day'),
  -- 반입 완료 → 검수 대기
  ('20000000-0000-4000-8000-000000000004', 'D2E8Q55', '10000000-0000-4000-8000-000000000009', 'BNC', '스윙바운서 코지', 2023, '상',
   '진동 잘 되고 천 커버 세탁했어요.', 'dropoff', 'GU', null, 'received', now() + interval '9 days', null, null,
   now() - interval '5 days', now() - interval '1 day'),
  -- 작업자 검수 끝 → 담당자 승인 대기
  ('20000000-0000-4000-8000-000000000005', 'D7F1R40', '10000000-0000-4000-8000-000000000010', 'CHR', '하이체어 스텝업', 2022, '상',
   '식판·벨트 다 있어요.', 'dropoff', 'JY', null, 'awaiting_approval', now() + interval '6 days', null, null,
   now() - interval '8 days', now() - interval '3 hours'),
  -- 불합격 (안전)
  ('20000000-0000-4000-8000-000000000006', 'D4G6S07', '10000000-0000-4000-8000-000000000011', 'CST', '세이프맥스 2016', 2016, '중',
   '첫째 때 쓰던 카시트예요.', 'dropoff', 'JG', null, 'rejected', now() - interval '10 days', 'safety',
   '제조 후 6년이 지나 안전 기준에 맞지 않음', now() - interval '20 days', now() - interval '15 days');

insert into public.baby_inspections (donation_id, worker, checklist, recall, result, fail_kind, note, sanitized, approved_by, approved_at, created_at) values
  ('20000000-0000-4000-8000-000000000001', 'worker01', '{"parts": true, "frame": true, "wheels": true, "fabric": true, "washed": true}',
   '[]', 'pass', null, '상태 좋음', true, 'admin', now() - interval '130 days', now() - interval '131 days'),
  ('20000000-0000-4000-8000-000000000005', 'worker02', '{"parts": true, "frame": true, "wheels": true, "fabric": true, "washed": true}',
   '[]', 'pass', null, '식판 흠집 조금, 사용 문제 없음', true, null, null, now() - interval '3 hours'),
  ('20000000-0000-4000-8000-000000000006', 'worker03', '{"parts": true, "frame": true, "wheels": true, "fabric": false, "washed": false}',
   '[{"title": "세이프맥스 2018 버클 강도 미달 (모의 리콜)", "action": "사용 중지·회수"}]', 'fail', 'safety',
   '제조연도 2016, 권장 사용기간 초과', false, 'admin', now() - interval '15 days', now() - interval '16 days');

-- ---------- 대여 물품 ----------

insert into public.baby_assets (id, asset_no, item_type, model, made_year, depot_id, owner, manager, status, rental_count, donation_id, created_at) values
  ('30000000-0000-4000-8000-000000000001', 'GU-STR-001', 'STR', '휴대용 유모차 라이트폴드', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 2, '20000000-0000-4000-8000-000000000001', now() - interval '130 days'),
  ('30000000-0000-4000-8000-000000000002', 'GU-STR-002', 'STR', '디럭스 유모차 포레', 2021, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 5, null, now() - interval '300 days'),
  ('30000000-0000-4000-8000-000000000003', 'GU-STR-003', 'STR', '휴대용 유모차 미니', 2023, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'reserved', 1, null, now() - interval '90 days'),
  ('30000000-0000-4000-8000-000000000004', 'GU-WLK-001', 'WLK', '해피워커 W2', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 4, null, now() - interval '200 days'),
  ('30000000-0000-4000-8000-000000000005', 'GU-BNC-001', 'BNC', '스윙바운서 베이직', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 2, null, now() - interval '150 days'),
  ('30000000-0000-4000-8000-000000000006', 'GU-BNC-002', 'BNC', '스윙바운서 코지', 2021, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 6, null, now() - interval '320 days'),
  ('30000000-0000-4000-8000-000000000007', 'GU-CRR-001', 'CRR', '힙시트 아기띠 에어', 2023, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 2, null, now() - interval '100 days'),
  ('30000000-0000-4000-8000-000000000008', 'GU-CRR-002', 'CRR', '아기띠 클래식', 2022, 'GU', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'sanitizing', 3, null, now() - interval '180 days'),
  ('30000000-0000-4000-8000-000000000009', 'JY-STR-001', 'STR', '디럭스 유모차 포레', 2022, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 2, null, now() - interval '160 days'),
  ('30000000-0000-4000-8000-000000000010', 'JY-STR-002', 'STR', '휴대용 유모차 라이트폴드', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 1, null, now() - interval '80 days'),
  ('30000000-0000-4000-8000-000000000011', 'JY-BED-001', 'BED', '원목 아기침대 숲', 2021, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 3, null, now() - interval '400 days'),
  ('30000000-0000-4000-8000-000000000012', 'JY-BED-002', 'BED', '접이식 아기침대 폴디', 2022, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 2, null, now() - interval '210 days'),
  ('30000000-0000-4000-8000-000000000013', 'JY-WLK-001', 'WLK', '해피워커 W3', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 1, null, now() - interval '70 days'),
  ('30000000-0000-4000-8000-000000000014', 'JY-WLK-002', 'WLK', '원목 보행기 토닥', 2022, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 3, null, now() - interval '240 days'),
  ('30000000-0000-4000-8000-000000000015', 'JY-CHR-001', 'CHR', '하이체어 스텝업', 2021, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'available', 4, null, now() - interval '330 days'),
  ('30000000-0000-4000-8000-000000000016', 'JY-CHR-002', 'CHR', '부스터 식탁의자 냠냠', 2023, 'JY', '서울특별시 광진구', '광진구육아종합지원센터(가칭)', 'rented', 1, null, now() - interval '60 days'),
  ('30000000-0000-4000-8000-000000000017', 'JG-STR-001', 'STR', '휴대용 유모차 미니', 2022, 'JG', '서울특별시 광진구', '중곡동 주민센터(가칭)', 'available', 2, null, now() - interval '140 days'),
  ('30000000-0000-4000-8000-000000000018', 'JG-CRR-001', 'CRR', '힙시트 아기띠 에어', 2022, 'JG', '서울특별시 광진구', '중곡동 주민센터(가칭)', 'rented', 2, null, now() - interval '170 days'),
  ('30000000-0000-4000-8000-000000000019', 'JG-CHR-001', 'CHR', '하이체어 스텝업', 2022, 'JG', '서울특별시 광진구', '중곡동 주민센터(가칭)', 'available', 1, null, now() - interval '110 days');

update public.baby_donations set asset_id = '30000000-0000-4000-8000-000000000001' where id = '20000000-0000-4000-8000-000000000001';

-- ---------- 대여 (예약·대여중은 물품 상태와 맞춤) ----------

insert into public.baby_rentals (rental_no, person_id, asset_id, status, start_date, due_date, picked_up_at, returned_at, created_at) values
  ('R8H2T61', '10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'rented', current_date - 20, current_date + 40, now() - interval '20 days', null, now() - interval '22 days'),
  ('R1J5U72', '10000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000003', 'reserved', current_date + 1, current_date + 61, null, null, now() - interval '1 day'),
  ('R6K3V83', '10000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000004', 'rented', current_date - 53, current_date + 7, now() - interval '53 days', null, now() - interval '55 days'),
  ('R4L9W94', '10000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000010', 'rented', current_date - 61, current_date - 1, now() - interval '61 days', null, now() - interval '62 days'),
  ('R2M7X05', '10000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000012', 'rented', current_date - 30, current_date + 60, now() - interval '30 days', null, now() - interval '31 days'),
  ('R9N1Y16', '10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000016', 'rented', current_date - 10, current_date + 80, now() - interval '10 days', null, now() - interval '11 days'),
  ('R3P8Z27', '10000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000018', 'rented', current_date - 45, current_date + 15, now() - interval '45 days', null, now() - interval '46 days'),
  -- 지난 대여 (김나눔이 기부한 유모차가 세 가정에서 쓰인 기록)
  ('R5Q2A38', '10000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000001', 'returned', current_date - 128, current_date - 68, now() - interval '128 days', now() - interval '70 days', now() - interval '129 days'),
  ('R7R4B49', '10000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000001', 'returned', current_date - 66, current_date - 6, now() - interval '66 days', now() - interval '24 days', now() - interval '67 days');

-- ---------- 알림 (화면 안 알림 카드) ----------

insert into public.baby_notices (person_id, donation_id, message, created_at) values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '기부 의사가 접수됐어요. 14일 안에 서로 장난감도서관 구의점(가칭)로 가져다주시면 검수·소독 후 대여 물품으로 등록돼요.', now() - interval '134 days'),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '기부하신 유모차가 검수·소독을 마치고 서울특별시 광진구 대여 물품(GU-STR-001)으로 등록됐어요. 이제 이웃이 빌려 쓸 수 있어요.', now() - interval '130 days'),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '기부하신 유모차가 지금까지 1가정에서 쓰였어요. 나눠 주셔서 고마워요.', now() - interval '70 days'),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '기부하신 유모차가 지금까지 2가정에서 쓰였어요. 나눠 주셔서 고마워요.', now() - interval '24 days'),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '기부하신 유모차가 지금 세 번째 가정에서 쓰이고 있어요. 나눠 주셔서 고마워요.', now() - interval '20 days'),
  ('10000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000006', '안전 기준에 맞지 않아 대여 물품으로 쓸 수 없어요(제조 후 6년이 지나 안전 기준에 맞지 않음). 안전을 위해 폐기를 안내드려요.', now() - interval '15 days');

-- ---------- 작업 기록 (최근 2주, 공공일자리 실적) ----------

insert into public.work_logs (worker, task, target, created_at)
select w, t, 'SEED', now() - make_interval(days => d, hours => h)
from (values ('worker01'), ('worker02'), ('worker03')) as ws(w)
cross join generate_series(1, 14) as d
cross join lateral (values ('sanitize', 9), ('return_check', 11), ('receive', 13), ('inspect', 15), ('handover', 16)) as tk(t, h)
where (hashtext(w || d::text || t) & 2147483647) % 100 < 45;

-- ---------- 찾았지만 없었던 수요 (최근 3주) ----------

insert into public.baby_demand_logs (question, item_type, item_word, area, matched, available, created_at) values
  ('신생아 카시트 빌릴 곳 있어?', null, '카시트', '광진구', false, null, now() - interval '1 day'),
  ('광진구 카시트 대여', null, '카시트', '광진구', false, null, now() - interval '2 days'),
  ('구의동 카시트 빌리고 싶어요', null, '카시트', '광진구', false, null, now() - interval '3 days'),
  ('주니어 카시트 대여되나요', null, '카시트', '광진구', false, null, now() - interval '5 days'),
  ('자양동 신생아 카시트', null, '카시트', '광진구', false, null, now() - interval '6 days'),
  ('아기 카시트 한 달만', null, '카시트', '광진구', false, null, now() - interval '9 days'),
  ('구의동 보행기 빌릴 곳', 'WLK', '보행기', '광진구', true, 0, now() - interval '2 days'),
  ('보행기 다음 주부터 한 달', 'WLK', '보행기', '광진구', true, 0, now() - interval '4 days'),
  ('유아 자전거 대여', null, '유아 자전거', '광진구', false, null, now() - interval '7 days'),
  ('젖병 소독기 빌릴 수 있어?', null, '젖병 소독기', '광진구', false, null, now() - interval '8 days'),
  ('아기 욕조 대여', null, '아기 욕조', '광진구', false, null, now() - interval '12 days'),
  ('유모차 빌릴 곳', 'STR', '유모차', '광진구', true, 2, now() - interval '1 day'),
  ('아기침대 대여', 'BED', '아기침대', '광진구', true, 1, now() - interval '3 days');

-- ---------- 나눔터 카드 만들기 ----------

select private.baby_sync_resources();

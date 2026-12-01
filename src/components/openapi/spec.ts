// Open API 명세 (안내 화면·바로 해보기에서 함께 쓴다)

export type Param = { name: string; required?: boolean; desc: string; example?: string };
export type Endpoint = {
  id: string;
  title: string;
  method: "GET";
  path: string; // {id} 자리표시 포함
  desc: string;
  params: Param[];
  sample: string; // 바로 해보기 기본 질의 (key 제외)
  response: string;
};

export const KEY_PARAM: Param = { name: "key", required: true, desc: "발급받은 인증키 40자. X-API-Key 헤더로 보내도 됩니다." };

export const ENDPOINTS: Endpoint[] = [
  {
    id: "sports",
    title: "체육시설 예약 서비스 목록",
    method: "GET",
    path: "/api/openapi/v1/sports",
    desc: "서울시 공공서비스예약의 체육시설 예약 서비스를 자치구·종목·이름으로 찾습니다. 같은 시설이라도 평일·주말, 월별 회차가 따로 한 건씩입니다.",
    params: [
      { name: "sigungu", desc: "자치구 이름", example: "광진구" },
      { name: "type", desc: "종목: 풋살장·테니스장·축구장·농구장·족구장·파크골프장·체육관·배드민턴장·야구장 등", example: "풋살장" },
      { name: "keyword", desc: "서비스·시설 이름 일부", example: "올림픽" },
      { name: "bookable", desc: "true면 지금 예약 접수 중인 것만", example: "true" },
      { name: "page", desc: "쪽 번호 (기본 1)", example: "1" },
      { name: "size", desc: "한 쪽 건수 1~100 (기본 20)", example: "20" },
    ],
    sample: "sigungu=광진구&type=풋살장&bookable=true&size=10",
    response: `{
  "result": { "code": "INFO-000", "message": "정상 처리되었습니다." },
  "data_kind": "sample",
  "total_count": 12, "page": 1, "size": 5,
  "items": [{
    "id": "0b6c…(UUID)",
    "service_id": "S2611…",
    "name": "…테니스장 이용",
    "type": "테니스장",
    "facility": "○○공원 테니스장>1번 코트",
    "sigungu": "마포구", "lat": 37.56, "lng": 126.89,
    "fee": "유료", "apply_status": "접수중", "bookable": true,
    "schedule": { "weekdays": [1,2,3,4,5], "open_time": "06:00", "close_time": "22:00", "slot_minutes": 60 },
    "booking_url": "https://yeyak.seoul.go.kr/…"
  }]
}`,
  },
  {
    id: "detail",
    title: "예약 서비스 상세",
    method: "GET",
    path: "/api/openapi/v1/sports/{id}",
    desc: "목록의 id로 서비스 하나를 조회합니다. 이용 요금·환불 기준·주의사항이 담긴 안내문(description)이 함께 옵니다.",
    params: [{ name: "{id}", required: true, desc: "목록 응답의 id (주소 안에 넣음)" }],
    sample: "",
    response: `{
  "result": { "code": "INFO-000", "message": "정상 처리되었습니다." },
  "item": { "id": "…", "name": "…", "type": "테니스장", "…": "…",
            "description": "◈ 이용시간 ◈ …" }
}`,
  },
  {
    id: "slots",
    title: "날짜·시간별 예약 현황",
    method: "GET",
    path: "/api/openapi/v1/sports/{id}/slots",
    desc: "서비스 하나의 시간칸을 날짜순으로 줍니다. 오늘부터 14일치가 있으며 매일 0시 10분에 새로 만들어집니다. 상태는 available(빈 시간)·booked(예약됨)·closed(이미 지난 시간)입니다.",
    params: [
      { name: "{id}", required: true, desc: "목록 응답의 id (주소 안에 넣음)" },
      { name: "from", desc: "시작일 YYYY-MM-DD (기본 오늘)", example: "2026-12-05" },
      { name: "to", desc: "종료일 (기본 시작일+6일, 최대 14일)", example: "2026-12-07" },
      { name: "status", desc: "available·booked·closed 중 하나만", example: "available" },
    ],
    sample: "status=available",
    response: `{
  "result": { "code": "INFO-000", "message": "정상 처리되었습니다." },
  "data_kind": "sample",
  "id": "…", "name": "…", "from": "2026-12-05", "to": "2026-12-07",
  "total_count": 36, "available_count": 9,
  "items": [
    { "date": "2026-12-05", "start": "06:00", "end": "07:00", "status": "available" },
    { "date": "2026-12-05", "start": "07:00", "end": "08:00", "status": "booked" }
  ]
}`,
  },
  {
    id: "available",
    title: "빈 시간 찾기",
    method: "GET",
    path: "/api/openapi/v1/slots/available",
    desc: "날짜·자치구·종목·시간대로 지금 비어 있는 시간을 찾습니다. 시설마다 빈 시간이 가장 많은 서비스 하나를 빈 시간 많은 순으로 줍니다. AI 비서가 \"토요일 저녁 마포구 풋살장\" 같은 질문에 답할 때 쓰기 좋습니다.",
    params: [
      { name: "date", desc: "날짜 YYYY-MM-DD (기본 오늘)", example: "2026-12-05" },
      { name: "to", desc: "여러 날을 볼 때 종료일 (최대 7일)", example: "2026-12-06" },
      { name: "sigungu", desc: "자치구 이름", example: "광진구" },
      { name: "type", desc: "종목", example: "풋살장" },
      { name: "time_from", desc: "이 시각 이후 HH:MM", example: "18:00" },
      { name: "time_to", desc: "이 시각 이전 HH:MM", example: "22:00" },
      { name: "limit", desc: "시설 수 1~20 (기본 10)", example: "10" },
    ],
    sample: "type=풋살장&time_from=18:00",
    response: `{
  "result": { "code": "INFO-000", "message": "정상 처리되었습니다." },
  "data_kind": "sample",
  "date": "2026-12-05", "to": "2026-12-05",
  "total_count": 3,
  "items": [{
    "service": { "id": "…", "name": "…풋살장", "facility": "…", "booking_url": "…" },
    "available_count": 2, "total_count": 3,
    "slots": [{ "date": "2026-12-05", "start": "18:00", "end": "20:00", "status": "available" }]
  }]
}`,
  },
];

export const RESULT_CODES: [string, string, string][] = [
  ["INFO-000", "200", "정상 처리"],
  ["INFO-200", "200", "조건에 맞는 데이터 없음 (items가 빈 배열)"],
  ["ERROR-300", "401", "인증키 없음"],
  ["ERROR-301", "401", "인증키가 올바르지 않음"],
  ["ERROR-302", "403", "사용이 중지된 인증키"],
  ["ERROR-337", "429", "하루 호출 한도(1,000회) 초과"],
  ["ERROR-400", "400", "요청 값 형식 오류 (message에 이유)"],
  ["ERROR-404", "404", "해당 id의 서비스 없음"],
  ["ERROR-500", "500", "서버 오류"],
];

// 관리자 화면 검수용 예시 데이터 (서버 메모리). DB 함수(0012_admin_functions.sql)와 같은 이름·인자·결과 모양으로 흉내 낸다.
// 승인·숨김·병합·가져오기 등은 메모리에서만 바뀌고, 개발 서버를 다시 켜면 처음 상태로 돌아간다.
import type { Category } from "../types";
import type {
  ActionLog,
  AdminSource,
  ApplicationRow,
  ApplicationStatus,
  DashboardData,
  DupSide,
  DuplicatePair,
  LinkReport,
  LinkState,
  QualityReport,
  ResourceFull,
  ResourceRow,
  ResourceStatus,
  SearchReport,
  SubmissionFull,
  SyncRun,
  SyncStatus,
} from "./types";

// ---------- 기본 도구 ----------

const DAY = 86_400_000;
const now = () => Date.now();
const iso = (t: number) => new Date(t).toISOString();
const ago = (days: number, jitterHours = 0, rand = Math.random) => iso(now() - days * DAY - rand() * jitterHours * 3600_000);

function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let uuidCounter = 0;
const uuid = () => {
  uuidCounter += 1;
  const hex = uuidCounter.toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${hex}`;
};

const pick = <T,>(rand: () => number, arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const txt = (v: unknown, max = 1000) => (blank(v) ? null : String(v).trim().slice(0, max));
const num = (v: unknown) => (blank(v) ? null : Number(v));

class MockError extends Error {}
const fail = (message: string): never => {
  throw new MockError(message);
};

// 이름 비슷한 정도 (pg_trgm similarity 대신 글자 2개 묶음으로 근사)
function similarity(a: string, b: string) {
  const grams = (s: string) => {
    const t = ` ${s.replace(/\s+/g, " ").trim()} `;
    const set = new Set<string>();
    for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
    return set;
  };
  const x = grams(a);
  const y = grams(b);
  let common = 0;
  for (const g of x) if (y.has(g)) common++;
  return common / (x.size + y.size - common || 1);
}

function distanceM(lat1: number | null, lng1: number | null, lat2: number | null, lng2: number | null) {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return Math.round(6371000 * 2 * Math.asin(Math.sqrt(h)));
}

// ---------- 예시 데이터 만들기 ----------

type MockResource = Omit<ResourceFull, "quality" | "missing" | "last_refreshed" | "link" | "views_30d" | "actions" | "merged_into_name"> & {
  photos: string[];
};

type MockSubmission = Omit<SubmissionFull, "actions" | "resources" | "kind">;

type Store = {
  resources: Map<string, MockResource>;
  submissions: MockSubmission[];
  links: Map<string, { url: string; ok: boolean; status_code: number | null; error: string | null; final_url: string | null; fail_count: number; checked_at: string; last_ok_at: string | null }>;
  logs: { query: string; category: Category | null; sido: string | null; result_count: number; created_at: string }[];
  events: { resource_id: string; kind: "open" | "booking"; created_at: string }[];
  runs: SyncRun[];
  sources: { code: string; name: string; provider: string | null; homepage: string | null; priority: number; last_synced_at: string | null }[];
  pairs: (Omit<DuplicatePair, "a" | "b"> & { a_id: string; b_id: string })[];
  actions: (ActionLog & { target_type: string; target_id: string | null })[];
};

const REGIONS: { sido: string; factor: number; lat: number; lng: number; gu: { name: string; host: string; dongs: string[] }[] }[] = [
  { sido: "서울특별시", factor: 1.1, lat: 37.55, lng: 126.99, gu: [
    { name: "광진구", host: "gwangjin", dongs: ["구의1동", "자양2동", "중곡3동", "화양동"] },
    { name: "송파구", host: "songpa", dongs: ["잠실본동", "가락1동", "문정2동"] },
    { name: "마포구", host: "mapo", dongs: ["망원1동", "서교동", "공덕동"] },
    { name: "노원구", host: "nowon", dongs: ["상계5동", "중계2동", "월계1동"] },
  ] },
  { sido: "경기도", factor: 1.0, lat: 37.35, lng: 127.0, gu: [
    { name: "수원시", host: "suwon", dongs: ["매탄동", "영통동", "권선동"] },
    { name: "안산시", host: "ansan", dongs: ["고잔동", "원곡동", "사동"] },
    { name: "성남시", host: "seongnam", dongs: ["분당동", "정자동", "태평동"] },
    { name: "의왕시", host: "uiwang", dongs: ["내손동", "오전동"] },
  ] },
  { sido: "부산광역시", factor: 0.9, lat: 35.17, lng: 129.07, gu: [
    { name: "해운대구", host: "haeundae", dongs: ["우동", "좌동", "중동"] },
    { name: "부산진구", host: "busanjin", dongs: ["전포동", "부전동"] },
    { name: "사하구", host: "saha", dongs: ["괴정동", "하단동"] },
  ] },
  { sido: "대전광역시", factor: 0.95, lat: 36.35, lng: 127.38, gu: [
    { name: "유성구", host: "yuseong", dongs: ["봉명동", "노은동"] },
    { name: "서구", host: "seogu", dongs: ["둔산동", "월평동"] },
  ] },
  { sido: "세종특별자치시", factor: 1.05, lat: 36.48, lng: 127.29, gu: [
    { name: "세종특별자치시", host: "sejong", dongs: ["보람동", "도담동", "아름동"] },
  ] },
  { sido: "전남광주통합특별시", factor: 0.85, lat: 35.0, lng: 126.9, gu: [
    { name: "북구", host: "bukgu", dongs: ["운암동", "용봉동"] },
    { name: "순천시", host: "suncheon", dongs: ["조례동", "연향동"] },
    { name: "여수시", host: "yeosu", dongs: ["학동", "여서동"] },
  ] },
  { sido: "강원특별자치도", factor: 0.7, lat: 37.8, lng: 128.0, gu: [
    { name: "춘천시", host: "chuncheon", dongs: ["소양동", "후평동"] },
    { name: "원주시", host: "wonju", dongs: ["단구동", "무실동"] },
  ] },
  { sido: "경상남도", factor: 0.8, lat: 35.25, lng: 128.6, gu: [
    { name: "창원시", host: "changwon", dongs: ["상남동", "용호동"] },
    { name: "김해시", host: "gimhae", dongs: ["내외동", "장유1동"] },
  ] },
];

const TEMPLATES: Record<Category, string[]> = {
  parking: ["{dong} 공영주차장", "{gu}청 부설주차장", "{dong} 노상공영주차장", "{dong} 주민센터 주차장"],
  meeting: ["{dong} 행정복지센터 회의실", "{dong} 주민센터 다목적실", "{gu}청 소회의실"],
  lecture: ["{gu} 평생학습관 강의실", "{gu} 청소년수련관 강당", "{dong} 작은도서관 세미나실"],
  sports: ["{dong} 체육공원 풋살장", "{gu} 국민체육센터 테니스장", "{gu} 구민체육관", "{dong} 근린공원 족구장"],
  culture: ["{gu} 문화예술회관 소공연장", "{gu} 생활문화센터 연습실"],
  goods: ["{gu} 공구도서관 전동드릴", "{dong} 공유창고 캠핑용품", "{gu} 행사용품 대여 (천막)", "{gu} 유아용품 대여 (유모차)"],
  education: ["{gu} 코딩 교실", "{dong} 생활체육 교실"],
  other: ["{dong} 공유주방", "{gu} 청년공간 스튜디오"],
};

const CATEGORY_WEIGHTS: [Category, number][] = [
  ["parking", 26], ["meeting", 18], ["sports", 16], ["lecture", 10], ["goods", 12], ["culture", 8], ["education", 6], ["other", 4],
];

// 출처별 항목 채움 확률 (주소·좌표·운영기관·연락처·운영시간·요금·이용대상·신청방법·설명·사진)
const FILL: Record<AdminSource, number[]> = {
  eshare: [1, 0.92, 0.3, 0.2, 0.15, 0.2, 0.1, 0.99, 0.4, 0.6],
  seoul: [1, 0.95, 1, 0.8, 0.7, 1, 0.9, 1, 0.9, 0.9],
  local: [1, 0.85, 1, 0.9, 0.8, 0.85, 0.7, 0.95, 0.6, 0.4],
  private: [1, 0.6, 1, 0.9, 0.7, 0.8, 0.6, 0.5, 0.6, 0.5],
  opendata: [1, 0.8, 1, 0.9, 0.8, 0.9, 0.5, 0.6, 0.3, 0],
};

function weightedCategory(rand: () => number): Category {
  const total = CATEGORY_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let x = rand() * total;
  for (const [c, w] of CATEGORY_WEIGHTS) if ((x -= w) < 0) return c;
  return "other";
}

function createStore(): Store {
  const rand = seeded(20261026);
  const resources = new Map<string, MockResource>();
  let ext = 1000;

  const make = (source: AdminSource, region: (typeof REGIONS)[number], gu: (typeof REGIONS)[number]["gu"][number], category?: Category) => {
    const cat = category ?? weightedCategory(rand);
    const dong = pick(rand, gu.dongs);
    const guLabel = gu.name === "세종특별자치시" ? "세종시" : gu.name;
    const name = pick(rand, TEMPLATES[cat]).replace("{dong}", dong).replace("{gu}", guLabel);
    const fill = FILL[source].map((p) => rand() < Math.min(1, p * region.factor));
    const id = uuid();
    const n = ext++;
    const road = `${pick(rand, ["중앙로", "시청로", "문화로", "체육공원로", "평화로", "희망로"])} ${Math.floor(rand() * 300) + 1}`;
    const booking =
      source === "eshare"
        ? `https://www.eshare.go.kr/UserPortal/Upv/UpvDetail.do?rsrcNo=R${n}`
        : source === "seoul"
          ? `https://yeyak.seoul.go.kr/web/reservation/selectReservView.do?rsv_svc_id=S${n}`
          : source === "local"
            ? `https://reserve.${gu.host}.go.kr/facility/${n}`
            : source === "private"
              ? `https://booking.example.kr/${gu.host}/${n}`
              : null;
    const synced = source === "eshare" ? ago(4, 3, rand) : source === "seoul" ? ago(1, 2, rand) : null;
    const updated =
      source === "eshare" || source === "seoul" ? synced! : ago(source === "opendata" ? 60 + rand() * 200 : 5 + rand() * 180, 0, rand);
    const r: MockResource = {
      id,
      source,
      external_id: source === "private" ? `sub-${n}` : `${source.toUpperCase()}-${n}`,
      category: cat,
      class_name: null,
      name,
      address: `${region.sido} ${gu.name === region.sido ? "" : gu.name + " "}${road}`.replace(/\s+/g, " "),
      address_detail: rand() < 0.3 ? pick(rand, ["지하 1층", "2층", "본관 뒤편", "별관 3층"]) : null,
      sido: region.sido,
      sigungu: gu.name,
      lat: fill[1] ? region.lat + (rand() - 0.5) * 0.3 : null,
      lng: fill[1] ? region.lng + (rand() - 0.5) * 0.3 : null,
      booking_url: fill[7] ? booking : null,
      image_url: fill[9] ? `https://picsum.photos/seed/${n}/400/300` : null,
      provider: fill[2] ? `${region.sido === gu.name ? "" : region.sido.slice(0, 2) + " "}${guLabel}${source === "private" ? " 관리사무소" : "청"}` : null,
      fee: fill[5] ? pick(rand, ["무료", "1시간 1,000원", "2시간 10,000원", "1일 5,000원"]) : null,
      is_free: null,
      open_hours: fill[4] ? pick(rand, ["평일 09:00~18:00", "매일 06:00~22:00", "평일 09:00~21:00, 주말 10:00~17:00"]) : null,
      target: fill[6] ? pick(rand, ["누구나", "구민 우선", "관내 단체"]) : null,
      apply_method: fill[7] && source !== "eshare" ? "온라인 예약" : source === "opendata" && rand() < 0.5 ? "전화 예약" : null,
      contact: fill[3] ? `0${Math.floor(rand() * 60) + 2}-${Math.floor(rand() * 900) + 100}-${Math.floor(rand() * 9000) + 1000}` : null,
      description: fill[8] ? `${name} 이용 안내입니다. 예약 후 이용해 주세요.` : null,
      capacity: cat === "parking" ? Math.floor(rand() * 120) + 5 : cat === "goods" ? Math.floor(rand() * 10) + 1 : null,
      status: "approved",
      hidden_reason: null,
      merged_into: null,
      data_source: source === "opendata" ? "공공데이터포털 공영주차장 표준데이터" : null,
      synced_at: synced,
      verified_at: null,
      created_at: ago(30 + rand() * 300, 0, rand),
      updated_at: updated,
      photos: [],
    };
    resources.set(id, r);
    return r;
  };

  const regionOf = (sido: string) => REGIONS.find((r) => r.sido === sido)!;
  const counts: [AdminSource, number][] = [["eshare", 300], ["local", 40], ["private", 15], ["opendata", 25]];
  for (const [source, n] of counts) {
    for (let i = 0; i < n; i++) {
      const region = pick(rand, REGIONS);
      make(source, region, pick(rand, region.gu));
    }
  }
  const seoul = regionOf("서울특별시");
  for (let i = 0; i < 50; i++) make("seoul", seoul, pick(rand, seoul.gu));
  const opendata = [...resources.values()].filter((r) => r.source === "opendata");
  opendata.slice(0, 3).forEach((r) => (r.status = "pending"));

  // 중복 후보가 생기도록: 공유누리 자원과 거의 같은 지자체·서울시 자원
  const eshare = [...resources.values()].filter((r) => r.source === "eshare" && r.lat != null);
  eshare.slice(0, 14).forEach((e, i) => {
    const region = regionOf(e.sido!);
    const gu = region.gu.find((g) => g.name === e.sigungu)!;
    const source: AdminSource = e.sido === "서울특별시" && i % 2 === 0 ? "seoul" : "local";
    const d = make(source, region, gu, e.category);
    d.name = i % 3 === 0 ? e.name : e.name.replace("공영주차장", "주차장").replace("행정복지센터", "주민센터").replace(" (", "(") + (i % 3 === 2 ? " 1층" : "");
    d.address = i % 2 === 0 ? e.address : e.address!.replace(/(\d+)$/, (m) => String(Number(m) + 2));
    d.lat = e.lat! + (rand() - 0.5) * 0.001;
    d.lng = e.lng! + (rand() - 0.5) * 0.001;
    if (source === "seoul") e.booking_url = d.booking_url; // 공유누리 예약 링크가 서울시 예약으로 이어지는 경우
  });

  // 링크 점검 결과
  const links: Store["links"] = new Map();
  const urls = new Set([...resources.values()].map((r) => r.booking_url).filter(Boolean) as string[]);
  for (const url of urls) {
    const x = rand();
    const sickHost = url.includes("uiwang") || url.includes("booking.example.kr/wonju");
    if (x < 0.03) continue; // 아직 점검 안 함
    const dead = sickHost ? rand() < 0.7 : x > 0.95;
    const suspect = !dead && x > 0.92;
    const fail_count = dead ? 2 + Math.floor(rand() * 4) : suspect ? 1 : 0;
    links.set(url, {
      url,
      ok: !(dead || suspect),
      status_code: dead ? pick(rand, [404, 404, 410, 500, null]) : suspect ? pick(rand, [503, null]) : 200,
      error: dead || suspect ? pick(rand, ["Not Found", "응답 없음 (10초 초과)", "도메인을 찾을 수 없음 (ENOTFOUND)", "연결 거부"]) : null,
      final_url: null,
      fail_count,
      checked_at: ago(rand() * 6, 12, rand),
      last_ok_at: dead || suspect ? ago(8 + rand() * 40, 0, rand) : ago(rand() * 3, 0, rand),
    });
  }

  // 모음터 신청
  const SUBS: [string, Category, string, string, ApplicationStatus, number, string | null][] = [
    ["행복교회 부설주차장", "parking", "행복교회", "서울특별시 광진구 천호대로 632", "submitted", 12, null],
    ["푸른아파트 커뮤니티센터 회의실", "meeting", "푸른아파트 관리사무소", "경기도 수원시 영통구 매탄로 88", "submitted", 9, null],
    ["한빛상가 지하주차장 (야간 개방)", "parking", "한빛상가 번영회", "부산광역시 해운대구 우동 1411", "submitted", 2, null],
    ["새솔초등학교 운동장", "sports", "새솔초등학교", "세종특별자치시 보람동 새솔로 15", "submitted", 0, null],
    ["다온 공유창고 공구 세트", "goods", "다온 협동조합", "대전광역시 유성구 봉명동 545", "reviewing", 8, null],
    ["성모병원 직원주차장 주말 개방", "parking", "성모병원", "경기도 성남시 분당구 정자일로 95", "reviewing", 3, null],
    ["우리동네 작은도서관 세미나실", "lecture", "우리동네도서관", "서울특별시 마포구 망원로 77", "reviewing", 1, null],
    ["하늘교회 교육관", "lecture", "하늘교회", "경상남도 창원시 성산구 상남로 30", "approved", 4, "위치·개방 시간 확인 완료"],
    ["두레아파트 실내체육관", "sports", "두레아파트 관리사무소", "서울특별시 노원구 상계로 120", "published", 15, null],
    ["희망빌딩 부설주차장", "parking", "희망빌딩 관리단", "경기도 안산시 단원구 고잔로 60", "published", 20, null],
    ["김철수 개인 차고", "parking", "김철수", "서울특별시 송파구 잠실로 10", "rejected", 6, "개인 명의 자원은 등록할 수 없어요. 관리주체(기관·단체) 명의로 다시 신청해 주세요."],
    ["사랑상가 옥상 공간", "other", "사랑상가", "전남광주통합특별시 북구 운암로 22", "rejected", 10, "안전 시설(난간) 확인이 어려워 반려합니다."],
  ];
  const submissions: MockSubmission[] = SUBS.map(([name, category, provider, address, status, days, note], i) => {
    const created = now() - days * DAY - (i + 1) * 3600_000;
    const touched = status === "submitted" ? created : created + Math.min(days, 1) * DAY * 0.5;
    return {
      id: uuid(),
      seq: i + 1,
      receipt_no: ["A1B2C3D4", "9F8E7D6C", "5A4B3C2D", "7E6F5A4B", "3C2D1E0F", "B9A8C7D6", "E5F4A3B2", "C1D0E9F8", "D7C6B5A4", "F3E2D1C0", "A9B8C7D6", "B5C4D3E2"][i],
      status,
      category,
      name,
      address,
      address_detail: i % 3 === 0 ? "건물 뒤편" : null,
      capacity: category === "parking" ? 10 + i * 4 : null,
      open_hours: "평일 09:00~18:00, 일요일 제외",
      fee: i % 2 ? "무료" : "1시간 1,000원",
      target: "누구나",
      apply_method: "관리사무소 방문 또는 전화 예약",
      provider,
      provider_type: provider.includes("교회") ? "교회·종교시설" : provider.includes("아파트") ? "아파트 관리사무소" : provider.includes("학교") ? "학교" : "상가·빌딩",
      contact: `02-${400 + i}-${1000 + i * 37}`,
      description: `${name}을(를) 주민에게 개방합니다. 이용 전 연락 부탁드립니다.`,
      photos: [],
      review_note: note,
      resource_id: null,
      created_at: iso(created),
      updated_at: iso(touched),
      reviewed_at: ["approved", "published", "rejected"].includes(status) ? iso(touched) : null,
    };
  });
  // 등록된 신청은 자원과 연결
  for (const s of submissions.filter((x) => x.status === "published")) {
    const region = regionOf(s.address.split(" ")[0]);
    const gu = region.gu.find((g) => s.address.includes(g.name)) ?? region.gu[0];
    const r = make("private", region, gu, s.category);
    Object.assign(r, { name: s.name, address: s.address, provider: s.provider, contact: s.contact, external_id: `sub-${s.seq}` });
    s.resource_id = r.id;
  }

  // 검색 기록 (30일)
  const QUERIES: [string, Category | null, number, number][] = [
    ["주차장", "parking", 30, 120], ["풋살장", "sports", 22, 40], ["회의실", "meeting", 20, 60], ["텐트 대여", "goods", 14, 6],
    ["공구 대여", "goods", 13, 9], ["무료 주차", "parking", 12, 50], ["강당", "lecture", 10, 25], ["테니스장", "sports", 9, 18],
    ["캠핑용품", "goods", 8, 4], ["공유주방", "other", 6, 2], ["유모차 대여", "goods", 6, 3], ["스터디룸", "meeting", 5, 0],
    ["전기차 충전", "parking", 5, 0], ["탁구장", "sports", 4, 5], ["드론 대여", "goods", 3, 0], ["녹음실", "culture", 3, 0],
    ["반려견 놀이터", "other", 3, 0], ["VR 체험", "education", 2, 0], ["수영장", "sports", 4, 0], ["파티룸", "meeting", 3, 0],
  ];
  const AI = [
    "이번 주 토요일 풋살할 곳 알려줘", "광진구 무료 주차장 어디 있어?", "주말에 20명 회의할 공간", "아이랑 갈 만한 체험 공간",
    "텐트 빌릴 수 있는 곳", "반려견이랑 갈 수 있는 공공시설", "밤 10시 이후 여는 체육관", "녹음실 대여 가능한 곳",
  ];
  const logs: Store["logs"] = [];
  const totalWeight = QUERIES.reduce((s, q) => s + q[2], 0);
  for (let d = 29; d >= 0; d--) {
    const perDay = Math.round(18 + (29 - d) * 0.9 + rand() * 10);
    for (let i = 0; i < perDay; i++) {
      let x = rand() * totalWeight;
      const q = QUERIES.find((qq) => (x -= qq[2]) < 0) ?? QUERIES[0];
      const sido = rand() < 0.2 ? null : pick(rand, REGIONS).sido;
      logs.push({
        query: q[0],
        category: rand() < 0.6 ? q[1] : null,
        sido,
        result_count: q[3] === 0 ? 0 : Math.max(0, Math.round(q[3] * (0.5 + rand()))),
        created_at: iso(now() - d * DAY - rand() * DAY * 0.9),
      });
    }
    if (rand() < 0.8) {
      const a = pick(rand, AI);
      logs.push({ query: `[AI] ${a}`, category: null, sido: null, result_count: a.includes("녹음실") || a.includes("반려견") ? 0 : 3, created_at: iso(now() - d * DAY - rand() * DAY) });
    }
  }

  // 조회 기록: 일부 자원에 몰리게
  const approved = [...resources.values()].filter((r) => r.status === "approved");
  const events: Store["events"] = [];
  for (let i = 0; i < 2400; i++) {
    const idx = Math.floor(Math.pow(rand(), 2.4) * approved.length);
    const r = approved[idx];
    events.push({ resource_id: r.id, kind: rand() < 0.28 && r.booking_url ? "booking" : "open", created_at: iso(now() - rand() * 30 * DAY) });
  }

  // 동기화 기록
  const runs: SyncRun[] = [];
  let runId = 1;
  for (let d = 13; d >= 0; d--) {
    const start = now() - d * DAY - 6 * 3600_000;
    const eFail = d === 0 || d === 6;
    runs.push({
      id: runId++, source: "eshare", started_at: iso(start), finished_at: iso(start + (eFail ? 4 : 18) * 60_000),
      upserted: eFail ? 2100 : 56067 - d * 3, removed: null, status: eFail ? "failed" : "success",
      error: eFail ? (d === 0 ? "공유누리 API 응답 시간 초과 (rsrc/list/010500, 37페이지)" : "DB 저장 실패: canceling statement due to statement timeout") : null,
      note: null,
    });
    const sStart = start + 30 * 60_000;
    runs.push({ id: runId++, source: "seoul", started_at: iso(sStart), finished_at: iso(sStart + 11 * 60_000), upserted: 3006 - (d % 3), removed: d % 4 === 0 ? 2 : 0, status: "success", error: null, note: null });
  }
  runs.push({ id: runId++, source: "opendata", started_at: ago(21), finished_at: ago(21), upserted: 226, removed: null, status: "success", error: null, note: "공영주차장 표준데이터 수동 가져오기" });
  const lastSuccess = (code: string) => runs.filter((r) => r.source === code && r.status === "success").at(-1)?.finished_at ?? null;
  const sources: Store["sources"] = [
    { code: "local", name: "지자체 등록", provider: "지자체 담당자", homepage: null, priority: 0, last_synced_at: null },
    { code: "seoul", name: "서울시 공공서비스예약", provider: "서울특별시", homepage: "https://yeyak.seoul.go.kr", priority: 1, last_synced_at: lastSuccess("seoul") },
    { code: "eshare", name: "공유누리", provider: "행정안전부", homepage: "https://www.eshare.go.kr", priority: 2, last_synced_at: lastSuccess("eshare") },
    { code: "opendata", name: "공공데이터", provider: "공공데이터포털 등", homepage: "https://www.data.go.kr", priority: 3, last_synced_at: lastSuccess("opendata") },
    { code: "private", name: "민간", provider: "모음터 등록", homepage: null, priority: 4, last_synced_at: null },
  ];

  const store: Store = { resources, submissions, links, logs, events, runs, sources, pairs: [], actions: [] };
  refreshDuplicates(store, null);
  return store;
}

const g = globalThis as unknown as { __seoroseroAdminMock?: Store };
const db = () => (g.__seoroseroAdminMock ??= createStore());

// ---------- 계산 (SQL의 private.* 함수와 같은 규칙) ----------

const FIELDS = ["주소", "좌표", "운영기관", "연락처", "운영시간", "요금", "이용대상", "신청방법", "설명", "사진"] as const;

function missing(r: MockResource) {
  return [
    blank(r.address) && "주소",
    (r.lat == null || r.lng == null) && "좌표",
    blank(r.provider) && "운영기관",
    blank(r.contact) && "연락처",
    blank(r.open_hours) && "운영시간",
    blank(r.fee) && r.is_free == null && "요금",
    blank(r.target) && "이용대상",
    blank(r.booking_url) && blank(r.apply_method) && "신청방법",
    blank(r.description) && "설명",
    blank(r.image_url) && r.photos.length === 0 && "사진",
  ].filter(Boolean) as string[];
}
const quality = (r: MockResource) => (10 - missing(r).length) * 10;
const lastRefreshed = (r: MockResource) =>
  iso(Math.max(...[r.updated_at, r.synced_at, r.verified_at].filter(Boolean).map((t) => Date.parse(t!))));
const isStale = (r: MockResource) => Date.parse(lastRefreshed(r)) < now() - 90 * DAY;

function linkState(url: string | null): LinkState {
  if (blank(url)) return "none";
  const c = db().links.get(url!);
  if (!c) return "unchecked";
  if (c.ok) return "ok";
  return c.fail_count >= 2 ? "dead" : "suspect";
}

function log(type: string, id: string | null, action: string, note: string | null = null) {
  db().actions.unshift({ admin: "admin", action, note, at: iso(now()), target_type: type, target_id: id });
}
const actionsOf = (type: string, id: string) =>
  db().actions.filter((a) => a.target_type === type && a.target_id === id).map(({ admin, action, note, at }) => ({ admin, action, note, at }));

function validate(p: Record<string, unknown>) {
  const cats = ["meeting", "lecture", "sports", "parking", "culture", "goods", "education", "other"];
  if ("category" in p && !cats.includes(String(p.category ?? ""))) fail(`분류가 올바르지 않아요: ${p.category || "(빈 값)"}`);
  if ("name" in p && !(String(p.name ?? "").trim().length >= 2 && String(p.name).trim().length <= 200)) fail("자원 이름은 2~200자로 입력해 주세요.");
  if (!blank(p.booking_url) && !/^https?:\/\/\S+$/i.test(String(p.booking_url).trim())) fail(`예약 주소는 http:// 또는 https://로 시작해야 해요: ${p.booking_url}`);
  if (!blank(p.image_url) && !/^https?:\/\/\S+$/i.test(String(p.image_url).trim())) fail("사진 주소는 http:// 또는 https://로 시작해야 해요.");
  if (!blank(p.lat) || !blank(p.lng)) {
    const lat = Number(p.lat);
    const lng = Number(p.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) fail("숫자 칸(좌표·수량)에 숫자가 아닌 값이 있어요.");
    if (!(lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132)) fail("좌표가 우리나라 범위를 벗어났어요 (위도 33~39, 경도 124~132).");
  }
  if (!blank(p.capacity) && !(Number(p.capacity) >= 0 && Number(p.capacity) <= 1_000_000)) fail("수량은 0 이상 숫자로 입력해 주세요.");
  if (String(p.description ?? "").length > 5000) fail("설명은 5000자 이내로 입력해 주세요.");
}

// 자원 칸 덮어쓰기 (보낸 칸만)
const EDITABLE = [
  "category", "name", "class_name", "address", "address_detail", "sido", "sigungu", "lat", "lng", "booking_url", "image_url",
  "provider", "fee", "is_free", "open_hours", "target", "apply_method", "contact", "description", "capacity",
] as const;
function applyFields(r: MockResource, p: Record<string, unknown>) {
  for (const k of EDITABLE) {
    if (!(k in p)) continue;
    const v = p[k];
    if (k === "lat" || k === "lng" || k === "capacity") (r as Record<string, unknown>)[k] = num(v);
    else if (k === "is_free") r.is_free = v == null ? null : Boolean(v);
    else if (k === "category") r.category = v as Category;
    else if (k === "name") r.name = String(v).trim();
    else (r as Record<string, unknown>)[k] = txt(v, k === "description" ? 5000 : 1000);
  }
}

// ---------- 신청 ----------

function applicationRows(): Omit<ApplicationRow, "total">[] {
  return db().submissions.map((s) => {
    const pending = s.status === "submitted" || s.status === "reviewing";
    return {
      kind: "private",
      id: s.id,
      seq: s.seq,
      receipt_no: s.receipt_no,
      title: s.name,
      org: s.provider,
      region: s.address.split(" ").slice(0, 2).join(" "),
      status: s.status,
      created_at: s.created_at,
      updated_at: s.updated_at,
      idle_days: Math.floor((now() - Date.parse(s.updated_at)) / DAY),
      stale: pending && Date.parse(s.updated_at) < now() - 7 * DAY,
    };
  });
}

function listApplications(a: Record<string, unknown>): ApplicationRow[] {
  const q = txt(a.p_q);
  let rows = applicationRows().filter(
    (r) =>
      (!a.p_kind || r.kind === a.p_kind) &&
      (!a.p_status || r.status === a.p_status) &&
      (!a.p_stale_only || r.stale) &&
      (!q || r.title.includes(q) || r.org.includes(q) || r.receipt_no === q.toUpperCase()),
  );
  const pending = (r: (typeof rows)[number]) => r.status === "submitted" || r.status === "reviewing";
  rows = rows.sort((x, y) =>
    pending(x) !== pending(y) ? (pending(x) ? -1 : 1) : pending(x) ? x.created_at.localeCompare(y.created_at) : y.created_at.localeCompare(x.created_at),
  );
  const size = Math.min(Math.max(Number(a.p_size ?? 20), 1), 100);
  const page = Math.max(Number(a.p_page ?? 1), 1);
  return rows.slice((page - 1) * size, page * size).map((r) => ({ ...r, total: rows.length }));
}

function findSubmission(id: unknown) {
  return db().submissions.find((s) => s.id === id) ?? fail("신청을 찾을 수 없어요.");
}

// ---------- 자원 목록 ----------

function filtered(p: Record<string, unknown>) {
  const q = txt(p.q);
  return [...db().resources.values()].filter((r) => {
    if (p.source && r.source !== p.source) return false;
    if (p.sido && r.sido !== p.sido) return false;
    if (p.sigungu && r.sigungu !== p.sigungu) return false;
    if (p.category && r.category !== p.category) return false;
    if (p.status && r.status !== p.status) return false;
    if (q && !(r.name.includes(q) || r.address?.includes(q) || r.provider?.includes(q) || r.external_id === q || r.id === q)) return false;
    const c = r.booking_url ? db().links.get(r.booking_url) : undefined;
    switch (p.flag) {
      case "stale": return isStale(r);
      case "dead": return c ? !c.ok && c.fail_count >= 2 : false;
      case "suspect": return c ? !c.ok && c.fail_count === 1 : false;
      case "lowq": return quality(r) < 50;
      case "nolink": return blank(r.booking_url);
      default: return true;
    }
  });
}

function sortResources(rows: MockResource[], sort: unknown) {
  const byName = (a: MockResource, b: MockResource) => a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id);
  if (sort === "oldest") return rows.sort((a, b) => lastRefreshed(a).localeCompare(lastRefreshed(b)) || byName(a, b));
  if (sort === "quality") return rows.sort((a, b) => quality(a) - quality(b) || byName(a, b));
  if (sort === "recent") return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at) || byName(a, b));
  return rows.sort(byName);
}

function toRow(r: MockResource, total: number): ResourceRow {
  return {
    id: r.id, source: r.source, category: r.category, name: r.name, sido: r.sido, sigungu: r.sigungu, address: r.address,
    provider: r.provider, booking_url: r.booking_url, status: r.status, last_refreshed: lastRefreshed(r), stale: isStale(r),
    quality: quality(r), link_state: linkState(r.booking_url), total,
  };
}

function getResource(id: unknown): ResourceFull | null {
  const r = db().resources.get(String(id));
  if (!r) return null;
  const c = r.booking_url ? db().links.get(r.booking_url) : undefined;
  const ev = db().events.filter((e) => e.resource_id === r.id && Date.parse(e.created_at) > now() - 30 * DAY);
  return {
    ...r,
    quality: quality(r),
    missing: missing(r),
    last_refreshed: lastRefreshed(r),
    link: c ? { url: c.url, ok: c.ok, status_code: c.status_code, error: c.error, fail_count: c.fail_count, checked_at: c.checked_at, state: linkState(c.url) } : null,
    views_30d: { open: ev.filter((e) => e.kind === "open").length, booking: ev.filter((e) => e.kind === "booking").length },
    merged_into_name: r.merged_into ? (db().resources.get(r.merged_into)?.name ?? null) : null,
    actions: actionsOf("resource", r.id),
  };
}

// ---------- 리포트 ----------

const since = (days: number) => now() - days * DAY;
const countBy = <T,>(rows: T[], key: (r: T) => string) => {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return m;
};

function dashboard(): DashboardData {
  const s = db();
  const apps = countBy(s.submissions, (x) => x.status);
  const week = s.logs.filter((l) => Date.parse(l.created_at) > since(7));
  const kw = countBy(week.filter((l) => !l.query.startsWith("[AI]")), (l) => l.query);
  const zero = countBy(s.logs.filter((l) => Date.parse(l.created_at) > since(30) && l.result_count === 0), (l) => l.query);
  const res = [...s.resources.values()];
  const approved = res.filter((r) => r.status === "approved");
  const links = [...s.links.values()];
  const kstToday = new Date(new Date(now() + 9 * 3600_000).toISOString().slice(0, 10) + "T00:00:00+09:00").getTime();
  return {
    applications: [...apps].map(([status, rows]) => ({ kind: "private" as const, status: status as ApplicationStatus, n: rows.length })),
    stale_applications: listApplications({ p_stale_only: true, p_size: 5 }),
    top_keywords: [...kw].map(([query, rows]) => ({ query, n: rows.length, zero: rows.filter((r) => r.result_count === 0).length })).sort((a, b) => b.n - a.n).slice(0, 10),
    zero_keywords: [...zero].map(([query, rows]) => ({ query, n: rows.length })).sort((a, b) => b.n - a.n).slice(0, 8),
    searches: {
      today: s.logs.filter((l) => Date.parse(l.created_at) >= kstToday).length,
      week: week.length,
      ai_week: week.filter((l) => l.query.startsWith("[AI]")).length,
    },
    resources: {
      total: approved.length,
      hidden: res.filter((r) => r.status === "hidden").length,
      pending: res.filter((r) => r.status === "pending").length,
      stale: approved.filter(isStale).length,
      quality_avg: Math.round((approved.reduce((t, r) => t + quality(r), 0) / Math.max(approved.length, 1)) * 10) / 10,
    },
    links: {
      dead: links.filter((c) => !c.ok && c.fail_count >= 2).length,
      suspect: links.filter((c) => !c.ok && c.fail_count === 1).length,
      checked: links.length,
      last_checked_at: links.map((c) => c.checked_at).sort().at(-1) ?? null,
    },
    duplicates_pending: pendingPairs(null).length,
    sync: s.sources
      .filter((x) => ["eshare", "seoul", "opendata"].includes(x.code))
      .map((x) => ({ code: x.code, name: x.name, last_synced_at: x.last_synced_at, last_status: s.runs.filter((r) => r.source === x.code).at(-1)?.status ?? null })),
  };
}

function searchReport(days: number): SearchReport {
  const s = db();
  const d = Math.min(Math.max(days, 1), 365);
  const logs = s.logs.filter((l) => Date.parse(l.created_at) > since(d));
  const ev = s.events.filter((e) => Date.parse(e.created_at) > since(d));
  const kw = logs.filter((l) => !l.query.startsWith("[AI]"));
  const top = [...countBy(kw, (l) => l.query)]
    .map(([query, rows]) => ({
      query, n: rows.length,
      avg_results: Math.round(rows.reduce((t, r) => t + r.result_count, 0) / rows.length),
      zero_pct: Math.round((100 * rows.filter((r) => r.result_count === 0).length) / rows.length),
    }))
    .sort((a, b) => b.n - a.n).slice(0, 20);
  const zero = [...countBy(logs.filter((l) => l.result_count === 0), (l) => l.query)]
    .map(([query, rows]) => {
      const sidos = countBy(rows.filter((r) => r.sido), (r) => r.sido!);
      const topSido = [...sidos].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? null;
      return { query: query.replace(/^\[AI\] /, ""), ai: query.startsWith("[AI]"), n: rows.length, last_at: rows.map((r) => r.created_at).sort().at(-1)!, sido: topSido };
    })
    .sort((a, b) => b.n - a.n).slice(0, 20);
  const res = (id: string) => s.resources.get(id)!;
  const viewsRC = [...countBy(ev, (e) => `${res(e.resource_id).sido ?? "지역 미상"}|${res(e.resource_id).category}`)].map(([k, rows]) => {
    const [sido, category] = k.split("|");
    return { sido, category: category as Category, opens: rows.filter((r) => r.kind === "open").length, bookings: rows.filter((r) => r.kind === "booking").length };
  });
  const topRes = [...countBy(ev, (e) => e.resource_id)]
    .sort((a, b) => b[1].length - a[1].length).slice(0, 20)
    .map(([id, rows]) => {
      const r = res(id);
      return { id, name: r.name, source: r.source, category: r.category, sido: r.sido, sigungu: r.sigungu, opens: rows.filter((x) => x.kind === "open").length, bookings: rows.filter((x) => x.kind === "booking").length };
    });
  const daily = Array.from({ length: d + 1 }, (_, i) => {
    const start = new Date(new Date(since(d - i) + 9 * 3600_000).toISOString().slice(0, 10) + "T00:00:00+09:00").getTime();
    const inDay = (t: string) => Date.parse(t) >= start && Date.parse(t) < start + DAY;
    const dayLogs = logs.filter((l) => inDay(l.created_at));
    return { day: new Date(start + 9 * 3600_000).toISOString().slice(0, 10), searches: dayLogs.length, zero: dayLogs.filter((l) => l.result_count === 0).length, views: ev.filter((e) => inDay(e.created_at)).length };
  });
  return {
    days: d,
    totals: {
      searches: kw.length, ai: logs.length - kw.length, zero: logs.filter((l) => l.result_count === 0).length,
      opens: ev.filter((e) => e.kind === "open").length, bookings: ev.filter((e) => e.kind === "booking").length,
    },
    top_queries: top,
    zero_queries: zero,
    ai_questions: logs.filter((l) => l.query.startsWith("[AI]")).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20)
      .map((l) => ({ query: l.query.replace(/^\[AI\] /, ""), result_count: l.result_count, at: l.created_at })),
    search_by_region_category: [...countBy(kw, (l) => `${l.sido ?? "지역 미지정"}|${l.category ?? "all"}`)].map(([k, rows]) => {
      const [sido, category] = k.split("|");
      return { sido, category: category as Category | "all", n: rows.length };
    }),
    views_by_region_category: viewsRC,
    top_resources: topRes,
    daily,
  };
}

function qualityReport(sido: string | null, source: string | null): QualityReport {
  const all = [...db().resources.values()].filter((r) => r.status === "approved" && (!source || r.source === source));
  const scoped = all.filter((r) => !sido || (r.sido ?? "지역 미상") === sido);
  const avg = (rows: MockResource[]) => Math.round((rows.reduce((t, r) => t + quality(r), 0) / Math.max(rows.length, 1)) * 10) / 10;
  const regionKey = (r: MockResource) => (sido ? (r.sigungu ?? "(시·군·구 미상)") : (r.sido ?? "지역 미상"));
  return {
    national: { n: all.length, avg: avg(all) },
    scope: { n: scoped.length, avg: avg(scoped) },
    regions: [...countBy(scoped, regionKey)]
      .map(([region, rows]) => ({ region, n: rows.length, avg: avg(rows), low_pct: Math.round((100 * rows.filter((r) => quality(r) < 50).length) / rows.length) }))
      .sort((a, b) => b.avg - a.avg),
    by_source: [...countBy(scoped, (r) => r.source)].map(([s, rows]) => ({ source: s as AdminSource, n: rows.length, avg: avg(rows) })).sort((a, b) => b.avg - a.avg),
    fields: FIELDS.map((field) => ({
      field,
      filled_pct: Math.round((100 - (100 * scoped.filter((r) => missing(r).includes(field)).length) / Math.max(scoped.length, 1)) * 10) / 10,
    })),
    histogram: [...countBy(scoped, (r) => String(quality(r)))].map(([score, rows]) => ({ score: Number(score), n: rows.length })).sort((a, b) => a.score - b.score),
  };
}

function linkReport(): LinkReport {
  const s = db();
  const visible = [...s.resources.values()].filter((r) => r.status !== "hidden");
  const urls = new Set(visible.map((r) => r.booking_url).filter((u) => u && /^https?:\/\//i.test(u)));
  const checks = [...s.links.values()];
  const host = (u: string) => u.match(/^https?:\/\/([^/]+)/)?.[1] ?? u;
  return {
    summary: {
      urls: urls.size, checked: checks.length, ok: checks.filter((c) => c.ok).length,
      suspect: checks.filter((c) => !c.ok && c.fail_count === 1).length, dead: checks.filter((c) => !c.ok && c.fail_count >= 2).length,
      checked_24h: checks.filter((c) => Date.parse(c.checked_at) > since(1)).length,
      last_checked_at: checks.map((c) => c.checked_at).sort().at(-1) ?? null,
    },
    by_host: [...countBy(checks, (c) => host(c.url))]
      .map(([h, rows]) => ({ host: h, dead: rows.filter((c) => !c.ok && c.fail_count >= 2).length, suspect: rows.filter((c) => !c.ok && c.fail_count === 1).length, checked: rows.length }))
      .filter((x) => x.dead + x.suspect > 0)
      .sort((a, b) => b.dead - a.dead || b.suspect - a.suspect).slice(0, 15),
    broken: checks
      .filter((c) => !c.ok)
      .sort((a, b) => b.fail_count - a.fail_count || b.checked_at.localeCompare(a.checked_at))
      .slice(0, 100)
      .map((c) => {
        const rs = visible.filter((r) => r.booking_url === c.url);
        return {
          url: c.url, status_code: c.status_code, error: c.error, fail_count: c.fail_count, checked_at: c.checked_at, last_ok_at: c.last_ok_at,
          resources: rs.length, example: rs[0] ? { id: rs[0].id, name: rs[0].name, source: rs[0].source } : null,
        };
      }),
  };
}

// ---------- 중복 ----------

function refreshDuplicates(s: Store, sido: string | null) {
  let added = 0;
  const eshare = [...s.resources.values()].filter((r) => r.source === "eshare" && r.status !== "hidden");
  const others = [...s.resources.values()].filter((r) => ["local", "private", "opendata", "seoul"].includes(r.source) && r.status !== "hidden" && (!sido || r.sido === sido));
  let nextId = Math.max(0, ...s.pairs.map((p) => p.id)) + 1;
  for (const a of others) {
    for (const b of eshare) {
      if (b.sigungu !== a.sigungu) continue;
      const sim = similarity(a.name, b.name);
      const dist = distanceM(a.lat, a.lng, b.lat, b.lng);
      const sameBooking = a.source === "seoul" && !!a.booking_url && a.booking_url === b.booking_url;
      const sameAddr = !!a.address && a.address === b.address;
      const hit = sameBooking || (sameAddr && sim >= 0.3) || (sim >= 0.5 && dist != null && dist <= 300) || (sim >= 0.8 && dist != null && dist <= 1000);
      if (!hit || s.pairs.some((p) => p.a_id === a.id && p.b_id === b.id)) continue;
      s.pairs.push({
        id: nextId++, a_id: a.id, b_id: b.id, reason: sameBooking ? "same_booking" : sameAddr ? "same_address" : "near_similar",
        name_sim: Math.round(sim * 100) / 100, distance_m: dist, status: "pending", resolved_by: null, resolved_at: null,
      });
      added++;
    }
  }
  return added;
}

const side = (r: MockResource): DupSide => ({
  id: r.id, source: r.source, name: r.name, category: r.category, address: r.address, address_detail: r.address_detail, provider: r.provider,
  contact: r.contact, booking_url: r.booking_url, lat: r.lat, lng: r.lng, status: r.status, quality: quality(r), sido: r.sido, sigungu: r.sigungu,
});

function pendingPairs(sido: string | null) {
  const s = db();
  return s.pairs.filter((p) => {
    const a = s.resources.get(p.a_id);
    const b = s.resources.get(p.b_id);
    return a && b && p.status === "pending" && a.status !== "hidden" && b.status !== "hidden" && (!sido || a.sido === sido);
  });
}

function fillEmpty(keep: MockResource, from: MockResource) {
  const keys = ["address", "address_detail", "lat", "lng", "provider", "contact", "open_hours", "fee", "is_free", "target", "apply_method", "booking_url", "image_url", "description", "capacity"] as const;
  for (const k of keys) if (blank(keep[k])) (keep as Record<string, unknown>)[k] = from[k];
  keep.updated_at = iso(now());
}

// ---------- 진입점 ----------

export function mockRpc(fn: string, a: Record<string, unknown>): unknown {
  const s = db();
  switch (fn) {
    case "admin_list_applications":
      return listApplications(a);

    case "admin_get_application": {
      const sub = s.submissions.find((x) => x.id === a.p_id);
      if (!sub || a.p_kind !== "private") return null;
      const linked = [...s.resources.values()].filter((r) => r.id === sub.resource_id);
      return { ...sub, kind: "private", actions: actionsOf("private", sub.id), resources: linked.map((r) => ({ id: r.id, name: r.name, status: r.status, source: r.source })) } satisfies SubmissionFull;
    }

    case "admin_set_application_status": {
      const status = String(a.p_status);
      const note = txt(a.p_note);
      if (!["submitted", "reviewing", "approved", "rejected"].includes(status)) fail("바꿀 수 없는 상태예요.");
      if (status === "rejected" && !note) fail("반려 사유를 입력해 주세요. 신청자가 진행 조회에서 볼 수 있어요.");
      const sub = findSubmission(a.p_id);
      if (sub.status === "published") fail("이미 등록(표출)된 신청이에요. 자원 관리에서 숨기거나 수정해 주세요.");
      sub.status = status as ApplicationStatus;
      sub.review_note = note ?? sub.review_note;
      sub.updated_at = iso(now());
      if (status === "approved" || status === "rejected") sub.reviewed_at = iso(now());
      log("private", sub.id, `status:${status}`, note);
      return null;
    }

    case "admin_publish_submission": {
      const sub = findSubmission(a.p_id);
      const p = (a.p ?? {}) as Record<string, unknown>;
      if (sub.status !== "approved" && sub.status !== "published") fail("승인한 뒤에 등록할 수 있어요.");
      validate({ ...p, name: p.name ?? sub.name, category: p.category ?? sub.category });
      let r = sub.resource_id ? s.resources.get(sub.resource_id) : undefined;
      if (!r) {
        r = {
          id: uuid(), source: "private", external_id: `sub-${sub.seq}`, category: sub.category, class_name: null, name: sub.name, address: sub.address,
          address_detail: null, sido: null, sigungu: null, lat: null, lng: null, booking_url: null, image_url: null, provider: sub.provider, fee: null,
          is_free: null, open_hours: null, target: null, apply_method: null, contact: null, description: null, capacity: null, status: "approved",
          hidden_reason: null, merged_into: null, data_source: null, synced_at: null, verified_at: null, created_at: iso(now()), updated_at: iso(now()),
          photos: sub.photos,
        };
        s.resources.set(r.id, r);
      }
      applyFields(r, p);
      Object.assign(r, { status: "approved", verified_at: iso(now()), updated_at: iso(now()) });
      sub.status = "published";
      sub.resource_id = r.id;
      sub.updated_at = iso(now());
      sub.reviewed_at ??= iso(now());
      log("private", sub.id, "publish");
      return r.id;
    }

    case "admin_list_resources": {
      const p = (a.p ?? {}) as Record<string, unknown>;
      const rows = sortResources(filtered(p), p.sort);
      const size = Math.min(Math.max(Number(a.p_size ?? 30), 1), 100);
      const page = Math.max(Number(a.p_page ?? 1), 1);
      return rows.slice((page - 1) * size, page * size).map((r) => toRow(r, rows.length));
    }

    case "admin_export_resources": {
      const p = (a.p ?? {}) as Record<string, unknown>;
      const rows = filtered(p).sort((x, y) =>
        `${x.source}|${x.sido}|${x.sigungu}|${x.name}`.localeCompare(`${y.source}|${y.sido}|${y.sigungu}|${y.name}`, "ko"),
      );
      const off = Math.max(Number(a.p_offset ?? 0), 0);
      return rows.slice(off, off + Math.min(Number(a.p_limit ?? 5000), 5000)).map((r) => {
        const rest: Partial<MockResource> = { ...r };
        delete rest.photos;
        return { ...rest, quality: quality(r), missing: missing(r).join(", "), last_refreshed: lastRefreshed(r), link_state: linkState(r.booking_url) };
      });
    }

    case "admin_get_resource":
      return getResource(a.p_id);

    case "admin_update_resource": {
      const p = (a.p ?? {}) as Record<string, unknown>;
      validate(p);
      const r = s.resources.get(String(a.p_id)) ?? fail("자원을 찾을 수 없어요.");
      applyFields(r, p);
      r.updated_at = r.verified_at = iso(now());
      log("resource", r.id, "update", `${Object.keys(p).length}개 항목`);
      return null;
    }

    case "admin_verify_resources": {
      const ids = (a.p_ids ?? []) as string[];
      let n = 0;
      for (const id of ids) {
        const r = s.resources.get(id);
        if (!r) continue;
        r.verified_at = iso(now());
        log("resource", id, "verify");
        n++;
      }
      return n;
    }

    case "admin_set_resources_status": {
      const status = String(a.p_status) as ResourceStatus;
      if (status !== "approved" && status !== "hidden") fail("바꿀 수 없는 상태예요.");
      const reason = txt(a.p_reason);
      let n = 0;
      for (const id of (a.p_ids ?? []) as string[]) {
        const r = s.resources.get(id);
        if (!r) continue;
        r.status = status;
        r.hidden_reason = status === "hidden" ? reason : null;
        if (status === "approved") r.merged_into = null;
        r.updated_at = iso(now());
        log("resource", id, status === "hidden" ? "hide" : "show", reason);
        n++;
      }
      return n;
    }

    case "admin_guess_coords": {
      const addr = String(a.p_address ?? "").trim();
      const hit = [...s.resources.values()]
        .filter((r) => r.lat != null && r.address)
        .map((r) => ({ r, sim: r.address === addr ? 2 : similarity(r.address!, addr) }))
        .filter((x) => x.sim >= 0.5)
        .sort((x, y) => y.sim - x.sim)[0];
      return hit ? [{ lat: hit.r.lat, lng: hit.r.lng, matched: `${hit.r.name} (${hit.r.address})` }] : [];
    }

    case "admin_import_resources": {
      const source = String(a.p_source) as AdminSource;
      if (source !== "local" && source !== "private") fail("지자체 등록 또는 민간 자원만 가져올 수 있어요.");
      const rows = (a.p_rows ?? []) as Record<string, unknown>[];
      if (!Array.isArray(rows) || rows.length < 1 || rows.length > 2000) fail("한 번에 1~2000행까지 가져올 수 있어요.");
      rows.forEach((row, i) => {
        try {
          if (blank(row.category) || blank(row.name)) fail("이름과 분류는 꼭 있어야 해요.");
          validate(row);
        } catch (e) {
          fail(`${row._row ?? i + 1}행: ${(e as Error).message}`);
        }
      });
      let inserted = 0;
      let updated = 0;
      for (const row of rows) {
        const extId = txt(row.external_id, 100) ?? `auto-${String(row.name).trim().toLowerCase()}|${txt(row.address) ?? ""}`;
        let r = [...s.resources.values()].find((x) => x.source === source && x.external_id === extId);
        if (r) updated++;
        else {
          inserted++;
          r = {
            id: uuid(), source, external_id: extId, category: row.category as Category, class_name: null, name: String(row.name).trim(), address: null,
            address_detail: null, sido: null, sigungu: null, lat: null, lng: null, booking_url: null, image_url: null, provider: null, fee: null,
            is_free: null, open_hours: null, target: null, apply_method: null, contact: null, description: null, capacity: null, status: "approved",
            hidden_reason: null, merged_into: null, data_source: null, synced_at: null, verified_at: null, created_at: iso(now()), updated_at: iso(now()),
            photos: [],
          };
          s.resources.set(r.id, r);
        }
        applyFields(r, Object.fromEntries(EDITABLE.map((k) => [k, row[k] ?? null])));
        Object.assign(r, { data_source: txt(a.p_label) ?? "엑셀 가져오기", verified_at: iso(now()), updated_at: iso(now()) });
      }
      log("import", source, "import", txt(a.p_label));
      return { inserted, updated };
    }

    case "admin_dashboard":
      return dashboard();
    case "admin_search_report":
      return searchReport(Number(a.p_days ?? 30));
    case "admin_quality_report":
      return qualityReport(txt(a.p_sido), txt(a.p_source));
    case "admin_link_report":
      return linkReport();

    case "admin_refresh_duplicates": {
      const n = refreshDuplicates(s, txt(a.p_sido));
      log("duplicate", txt(a.p_sido), "refresh", `${n}건 새로 찾음`);
      return n;
    }

    case "admin_list_duplicates": {
      const status = String(a.p_status ?? "pending");
      const sido = txt(a.p_sido);
      const rows = (status === "pending" ? pendingPairs(sido) : s.pairs.filter((p) => p.status === status && (!sido || s.resources.get(p.a_id)?.sido === sido)))
        .slice()
        .sort((x, y) => Number(y.reason === "same_booking") - Number(x.reason === "same_booking") || y.name_sim - x.name_sim || x.id - y.id);
      const size = Math.min(Math.max(Number(a.p_size ?? 20), 1), 50);
      const page = Math.max(Number(a.p_page ?? 1), 1);
      return {
        total: rows.length,
        items: rows.slice((page - 1) * size, page * size).map(({ a_id, b_id, ...p }) => ({ ...p, a: side(s.resources.get(a_id)!), b: side(s.resources.get(b_id)!) })),
      };
    }

    case "admin_resolve_duplicate": {
      const pair = s.pairs.find((p) => p.id === Number(a.p_id)) ?? fail("중복 후보를 찾을 수 없어요.");
      const action = String(a.p_action);
      if (!["keep_a", "keep_b", "hide_a", "hide_b", "dismiss"].includes(action)) fail("알 수 없는 처리예요.");
      const ra = s.resources.get(pair.a_id)!;
      const rb = s.resources.get(pair.b_id)!;
      if (action === "keep_a" || action === "keep_b") {
        const [keep, drop] = action === "keep_a" ? [ra, rb] : [rb, ra];
        fillEmpty(keep, drop);
        Object.assign(drop, { status: "hidden", merged_into: keep.id, hidden_reason: "중복 병합", updated_at: iso(now()) });
        pair.status = "merged";
        log("resource", drop.id, "merge", `→ ${keep.name}`);
        log("resource", keep.id, "merge_keep", `← ${drop.name}`);
      } else if (action === "hide_a" || action === "hide_b") {
        const drop = action === "hide_a" ? ra : rb;
        Object.assign(drop, { status: "hidden", hidden_reason: "중복", updated_at: iso(now()) });
        pair.status = "hidden";
        log("resource", drop.id, "hide", "중복");
      } else {
        pair.status = "dismissed";
      }
      pair.resolved_by = "admin";
      pair.resolved_at = iso(now());
      log("duplicate", String(pair.id), action);
      return null;
    }

    case "admin_sync_status": {
      const res = [...s.resources.values()];
      return {
        sources: s.sources.map((src) => {
          const mine = res.filter((r) => r.source === src.code);
          const runs = s.runs.filter((r) => r.source === src.code);
          return {
            ...src,
            approved: mine.filter((r) => r.status === "approved").length,
            hidden: mine.filter((r) => r.status === "hidden").length,
            newest_synced_at: mine.map((r) => r.synced_at).filter(Boolean).sort().at(-1) ?? null,
            last_run: runs.at(-1) ?? null,
            failures_7d: runs.filter((r) => r.status === "failed" && Date.parse(r.finished_at) > since(7)).length,
          };
        }),
        runs: s.runs.slice().reverse().slice(0, 30),
      } satisfies SyncStatus;
    }

    case "link_check_queue": {
      const visible = [...s.resources.values()].filter((r) => r.status !== "hidden" && r.booking_url);
      const urls = [...new Set(visible.map((r) => r.booking_url!))];
      const due = urls.filter((u) => {
        const c = s.links.get(u);
        return !c || (!c.ok && Date.parse(c.checked_at) < since(20 / 24)) || Date.parse(c.checked_at) < since(14);
      });
      return due.slice(0, Math.min(Number(a.p_limit ?? 300), 2000)).map((url) => ({ url }));
    }

    case "link_check_save": {
      const rows = (a.p_rows ?? []) as { url: string; ok: boolean; status_code: number | null; error: string | null; final_url: string | null }[];
      for (const row of rows) {
        const prev = s.links.get(row.url);
        s.links.set(row.url, {
          ...row,
          fail_count: row.ok ? 0 : (prev?.fail_count ?? 0) + 1,
          checked_at: iso(now()),
          last_ok_at: row.ok ? iso(now()) : (prev?.last_ok_at ?? null),
        });
      }
      return rows.length;
    }
  }
  return fail(`예시 데이터에 없는 기능이에요: ${fn}`);
}

export { MockError };

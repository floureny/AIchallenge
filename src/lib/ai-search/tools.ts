// AI 검색 도구: 모델(LLM 어댑터)이 호출하면 서버가 내부 DB·공유누리 상세 API에서 찾아 돌려준다 (서버 전용)
// 웹 검색은 쓰지 않는다. 모델은 여기서 돌려준 정보로만 답한다.
import { categoryOf, SOURCE_LABEL } from "../categories";
import { fetchEshareDetails, htmlToText, type EshareDetail } from "../eshare";
import { findResources } from "../resources";
import { TRADE_ENABLED } from "../features";
import { serverSupabase } from "../server-guard";
import type { Category, Resource } from "../types";
import type { ToolSpec } from "./llm";
import type { AskEvent, AskRequest, Recommendation } from "./types";

// 한 번의 질문 처리 동안 쓰는 상태
export type ToolContext = {
  location: AskRequest["location"];
  resources: Map<string, Resource>; // 검색으로 본 자원 (추천 카드용)
  details: Map<string, EshareDetail>; // 공유누리 실시간 상세 (자원 id 기준)
  emit: (event: AskEvent) => void;
};

const CATEGORY_VALUES: Category[] = ["parking", "meeting", "lecture", "sports", "culture", "goods", "education"];

// 도구 정의(JSON Schema)는 모델과 무관하게 같은 것을 쓴다 (어댑터가 각 모델 형식으로 바꿈)
export const TOOLS: ToolSpec[] = [
  {
    name: "search_resources",
    description:
      "서로서로 내부 DB(공유누리·공공데이터·민간 공유자원)에서 자원을 찾는다. 지역 우선 규칙이 내장되어 있다: " +
      "지역이 있으면 시군구 → 같은 시도까지만, 지역이 없고 near_me=true면 사용자 위치 반경 3→10→30→80km까지만 " +
      "결과가 5건 이상 모일 때까지 범위를 넓힌다. 지역도 위치도 없을 때만 전국에서 찾는다. 결과마다 어느 범위에서 찾았는지(scope)가 붙는다. " +
      "keyword는 자원 이름·주소에 들어갈 짧은 단어 하나가 가장 잘 맞는다(예: 풋살, 테니스, 세미나실). " +
      "결과가 0건일 때만 비슷한 다른 단어(예: 풋살 → 축구장)로 한 번 더 호출하라.",
    input_schema: {
      type: "object",
      properties: {
        keyword: { type: ["string", "null"], description: "자원 이름·주소에서 찾을 단어. 분류만으로 찾으려면 null" },
        category: {
          type: "string",
          enum: [...CATEGORY_VALUES, "all"],
          description:
            "parking 주차장, meeting 회의실, lecture 강의실·강당, sports 체육시설, culture 문화·숙박, goods 물품 대여, education 교육·강좌, all 전체",
        },
        sido: { type: ["string", "null"], description: "시도 정식 명칭 (예: 서울특별시, 경기도, 전남광주통합특별시). 질문에 없으면 null" },
        sigungu: { type: ["string", "null"], description: "시군구 (예: 송파구, 수원시). 질문에 없으면 null" },
        near_me: { type: "boolean", description: "질문에 지역이 없을 때 사용자 위치 기준으로 찾을지" },
      },
      required: ["keyword", "category", "sido", "sigungu", "near_me"],
      additionalProperties: false,
    },
  },
  {
    name: "get_resource_details",
    description:
      "자원의 상세 정보를 확인한다. 공유누리 자원은 공유누리 API에서 지금 바로 조회해 현재 신청 가능 여부, 무료 여부, " +
      "운영기관, 소개글(운영시간·요금·신청기간·이용 대상이 적혀 있음)을 돌려준다. 서울시 공공예약 자원은 접수 상태(apply_status), " +
      "접수 기간, 이용 기간, 이용 시간, 상세 설명을 돌려준다. 추천 전에 반드시 확인하라. 한 번에 최대 6개.",
    input_schema: {
      type: "object",
      properties: {
        ids: { type: "array", items: { type: "string" }, description: "search_resources 결과의 id" },
      },
      required: ["ids"],
      additionalProperties: false,
    },
  },
  {
    name: "find_open_slots",
    description:
      "서울시 공공서비스예약의 체육시설(풋살·축구·테니스·농구·배드민턴·족구·야구·탁구·체육관 등)에서 날짜·시간대별 빈 시간을 찾는다. " +
      "빈 시간은 내부 테스트용 예시 데이터다. 시설마다 빈 칸이 가장 많은 예약 서비스 하나를 돌려준다. " +
      "조건에 맞는 빈 시간이 없으면 도구가 스스로 한 단계만 넓혀 찾고(구 → 서울 전체, 하루 → 가까운 다른 날, 기간 → 비슷한 종목) expanded로 알려 준다. " +
      "결과를 받은 뒤 다른 조건으로 다시 호출하지 않는다.",
    input_schema: {
      type: "object",
      properties: {
        date_from: { type: "string", description: "찾을 첫날 YYYY-MM-DD ([오늘 기준] 달력으로 계산). 날짜를 말하지 않았으면 오늘" },
        date_to: { type: ["string", "null"], description: "마지막 날 YYYY-MM-DD. 하루만이면 null. 날짜를 말하지 않았으면 오늘+6일" },
        sport: { type: "string", description: "종목 한 단어 (예: 풋살, 테니스, 농구, 배드민턴, 체육관)" },
        sigungu: { type: ["string", "null"], description: "서울의 구 (예: 마포구). 서울 전체면 null" },
        time_from: { type: ["string", "null"], description: "이 시각 이후 (HH:MM, 예: 저녁이면 18:00). 없으면 null" },
        time_to: { type: ["string", "null"], description: "이 시각 이전 (HH:MM). 없으면 null" },
      },
      required: ["date_from", "date_to", "sport", "sigungu", "time_from", "time_to"],
      additionalProperties: false,
    },
  },
  {
    name: "find_rental_items",
    description:
      "광진구 모음터 대여 물품(주민 기부 물품을 지자체가 검수·소독해 빌려주는 물품)에서 품목을 보유한 거점과 지금 대여 가능한 수를 찾는다. " +
      "육아용품(유모차·아기침대·보행기·카시트 등)뿐 아니라 교복·한복 같은 의류, 공구, 텐트·캠핑용품, 도서 등 물품을 빌리려는 질문이면 품목과 관계없이 먼저 쓴다. " +
      "내부 테스트용 가상 데이터이고 거점 이름은 가칭이다. 보유하지 않은 품목이면 places가 비어 있다. 찾은 결과는 지자체 수요 리포트에 개인정보 없이 기록된다.",
    input_schema: {
      type: "object",
      properties: {
        item: { type: "string", description: "품목 한 단어 (예: 유모차, 카시트, 텐트, 교복, 전동드릴)" },
        sigungu: { type: ["string", "null"], description: "구 (예: 광진구). 없으면 null" },
        question: { type: "string", description: "사용자 질문 원문 (수요 기록용)" },
      },
      required: ["item", "sigungu", "question"],
      additionalProperties: false,
    },
  },
  {
    name: "suggest_followups",
    description:
      "사용자가 이어서 물어볼 만한 질문 예시를 화면에 버튼으로 보여 준다. 누르면 그대로 다음 질문이 된다. " +
      "찾는 결과가 없거나 범위를 넓혀 찾았을 때 꼭 호출하고, 그 밖에는 필요할 때만. 답변 글을 쓰기 전에 호출한다.",
    input_schema: {
      type: "object",
      properties: {
        questions: {
          type: "array",
          items: { type: "string", description: "사용자 말투의 짧은 질문 (예: 일요일에는 빈 곳 있어?)" },
          description: "2~3개",
        },
      },
      required: ["questions"],
      additionalProperties: false,
    },
  },
  {
    name: "show_recommendations",
    description:
      "최종 추천 자원을 사용자 화면에 예약 버튼이 있는 카드로 보여 준다. 답변 글을 쓰기 전에 한 번 호출한다. " +
      "추천 순서대로 1~5개. 알맞은 자원이 하나도 없으면 호출하지 않는다.",
    input_schema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              reason: { type: "string", description: "추천 이유 한 줄 (예: 토요일 08~18시 개방 · 내 위치에서 2.1km)" },
              tip: {
                type: ["string", "null"],
                description: "예약 팁 한 줄 (예: 이용일 30일 전부터 신청 가능, 송파구민만 주말 이용). 정보가 없으면 null",
              },
              slot_date: {
                type: ["string", "null"],
                description: "find_open_slots로 찾은 서울시 체육시설이면 카드에 시간 막대로 보여 줄 날짜 YYYY-MM-DD (빈 시간이 있는 날). 그 밖에는 null",
              },
            },
            required: ["id", "reason", "tip", "slot_date"],
            additionalProperties: false,
          },
        },
      },
      required: ["items"],
      additionalProperties: false,
    },
  },
];

// ---------- search_resources ----------

const COLUMNS =
  "id,source,external_id,category,name,address,address_detail,sido,sigungu,lat,lng,booking_url,image_url," +
  "provider,fee,open_hours,target,apply_method,contact,description,capacity,data_source,data_date,synced_at,updated_at," +
  "class_name,is_free,apply_status,bookable,apply_start_at,apply_end_at,use_start_date,use_end_date";

const TARGET_COUNT = 5;
const MAX_RETURN = 6; // Claude에게 돌려주는 건수 (많을수록 토큰이 든다)

type SearchInput = {
  keyword: string | null;
  category: Category | "all";
  sido: string | null;
  sigungu: string | null;
  near_me: boolean;
};

// PostgREST or() 문법을 깨는 문자 제거
const clean = (s: string) => s.replace(/[,()%*\\]/g, " ").trim();

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// 지금 신청할 수 있는 곳(서울시 접수중 등) 먼저. 검색 전용 DB 함수(find_resources)로 찾는다
async function queryRegion(input: SearchInput, sido: string | null, sigungu: string | null) {
  const { items } = await findResources(
    {
      keyword: input.keyword ? clean(input.keyword) : undefined,
      category: input.category === "all" ? undefined : input.category,
      sido: sido ?? undefined,
      sigungu: sigungu ? clean(sigungu) : undefined,
    },
    { order: "bookable", limit: 40, client: serverSupabase },
  );
  return items;
}

async function queryNearby(input: SearchInput, lat: number, lng: number, radiusKm: number) {
  const { data, error } = await serverSupabase.rpc("nearby_resources", {
    p_lat: lat,
    p_lng: lng,
    p_radius_km: radiusKm,
    p_category: input.category === "all" ? null : input.category,
    p_source: null,
    p_keyword: input.keyword ? clean(input.keyword) : null,
    p_limit: 40,
  });
  if (error) throw error;
  return (data ?? []) as Resource[];
}

// 시군구만 말했을 때(예: "송파구") 같은 시도로 넓히려면 시도를 알아야 한다
async function inferSido(sigungu: string) {
  const { data } = await serverSupabase
    .from("resources")
    .select("sido")
    .ilike("sigungu", `%${clean(sigungu)}%`)
    .not("sido", "is", null)
    .limit(1);
  return (data?.[0]?.sido as string | undefined) ?? null;
}

async function searchResources(input: SearchInput, ctx: ToolContext) {
  const loc = ctx.location;
  const tiers: { scope: string; run: () => Promise<Resource[]> }[] = [];

  if (input.sigungu) {
    tiers.push({
      scope: [input.sido, input.sigungu].filter(Boolean).join(" "),
      run: () => queryRegion(input, input.sido, input.sigungu),
    });
  }
  if (input.sido || input.sigungu) {
    const sido = input.sido ?? (await inferSido(input.sigungu!));
    if (sido) tiers.push({ scope: sido, run: () => queryRegion(input, sido, null) });
  } else if (input.near_me && loc) {
    for (const r of [3, 10, 30, 80]) {
      tiers.push({ scope: `내 위치 반경 ${r}km`, run: () => queryNearby(input, loc.lat, loc.lng, r) });
    }
  }
  // 전국은 지역도 위치도 모를 때만 (지역 안에 없으면 없다고 답하는 편이 낫다)
  if (!tiers.length) tiers.push({ scope: "전국", run: () => queryRegion(input, null, null) });

  // "회의실 회의실"처럼 검색어와 분류 이름이 겹치면 한 번만
  const catLabel = input.category !== "all" ? categoryOf(input.category).label : null;
  const what = [input.keyword, catLabel && !input.keyword?.includes(catLabel) ? catLabel : null].filter(Boolean).join(" ");
  const found: (Resource & { scope: string })[] = [];
  const tried: { scope: string; count: number }[] = [];

  for (const [i, tier] of tiers.entries()) {
    ctx.emit({ type: "status", text: `${i === 0 ? "" : "범위를 넓혀 "}${tier.scope}에서 ${what || "공유자원"} 찾는 중` });
    const rows = await tier.run();
    let added = 0;
    for (const r of rows) {
      // 같은 시설이 여러 번 등록된 경우(이름·주소 같음)도 하나로
      if (found.some((f) => f.id === r.id || (f.name === r.name && f.address === r.address))) continue;
      if (loc && r.lat != null && r.lng != null && r.distance_km == null) {
        r.distance_km = Math.round(distanceKm(loc.lat, loc.lng, r.lat, r.lng) * 10) / 10;
      }
      found.push({ ...r, scope: tier.scope });
      added++;
    }
    tried.push({ scope: tier.scope, count: added });
    if (found.length >= TARGET_COUNT) break;
  }

  // 같은 범위 안에서는 가까운 순
  const scopeOrder = tiers.map((t) => t.scope);
  found.sort(
    (a, b) =>
      scopeOrder.indexOf(a.scope) - scopeOrder.indexOf(b.scope) ||
      (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity),
  );
  const items = found.slice(0, MAX_RETURN);
  // 거리는 GPS 위치로 '내 주변'을 찾을 때만 보여 준다.
  // IP 추정 위치(시·구가 틀릴 수 있음)나 질문에 지역이 있을 때는 '229km' 같은 엉뚱한 거리가 붙지 않게 지운다.
  const showDistance = loc?.method === "gps" && !input.sido && !input.sigungu;
  for (const r of items) {
    if (!showDistance) delete r.distance_km;
    ctx.resources.set(r.id, r);
  }

  return {
    searched: tried, // 어떤 범위를 차례로 찾았고 각각 몇 건이 새로 나왔는지
    total_found: found.length,
    items: items.map((r) => ({
      id: r.id,
      name: r.name,
      category: categoryOf(r.category).label,
      source: SOURCE_LABEL[r.source],
      address: [r.address, r.address_detail].filter(Boolean).join(" ") || null,
      scope: r.scope,
      distance_km: r.distance_km ?? null,
      fee: r.fee,
      open_hours: r.open_hours,
      apply_status: r.apply_status,
    })),
  };
}

// ---------- get_resource_details ----------

async function loadResources(ids: string[], ctx: ToolContext) {
  const missing = ids.filter((id) => !ctx.resources.has(id));
  if (missing.length) {
    const { data } = await serverSupabase.from("resources").select(COLUMNS).in("id", missing);
    for (const r of (data ?? []) as unknown as Resource[]) ctx.resources.set(r.id, r);
  }
  return ids.map((id) => ctx.resources.get(id)).filter((r): r is Resource => Boolean(r));
}

async function loadEshareDetails(resources: Resource[], ctx: ToolContext) {
  const need = resources.filter((r) => r.source === "eshare" && r.external_id && !ctx.details.has(r.id));
  if (!need.length) return;
  try {
    const details = await fetchEshareDetails(need.map((r) => r.external_id!));
    for (const d of details) {
      const r = need.find((x) => x.external_id === d.rsrcNo);
      if (r) ctx.details.set(r.id, d);
    }
  } catch {
    // 공유누리 응답이 없으면 DB 정보만으로 안내한다
  }
}

// 소개글·유의사항 속 이용 제한 문장 (예: "토, 일, 공휴일 미개방")
// 긴 소개글에 묻혀 놓치지 않도록 자르기 전 전체 글에서 따로 뽑아 준다
const RESTRICTION = /미개방|비개방|휴관|휴무|이용\s*불가|사용\s*불가|대관\s*불가|불가능|운영\s*(중단|중지)|폐쇄|제외/;

function restrictionNotes(...texts: (string | null | undefined)[]) {
  const notes = texts
    .filter(Boolean)
    .join("\n")
    .split(/\n|(?<=[.!?])\s+/)
    .map((l) => l.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim())
    .filter((l) => RESTRICTION.test(l))
    .map((l) => l.slice(0, 120));
  return [...new Set(notes)].slice(0, 4);
}

async function getResourceDetails({ ids }: { ids: string[] }, ctx: ToolContext) {
  const resources = await loadResources(ids.slice(0, 6), ctx);
  ctx.emit({ type: "status", text: `후보 ${resources.length}곳의 운영·접수 정보를 확인하는 중` });
  await loadEshareDetails(resources, ctx);

  return resources.map((r) => {
    const d = ctx.details.get(r.id);
    return {
      id: r.id,
      name: r.name,
      address: [r.address, r.address_detail].filter(Boolean).join(" ") || null,
      distance_km: r.distance_km ?? null,
      source: SOURCE_LABEL[r.source],
      detail_class: d?.rsrcClsNm ?? null,
      operator: d?.rsrcInstNm ?? r.provider,
      class_name: r.class_name,
      apply_status: r.apply_status, // 서울시 공공예약: 접수중·예약마감·접수종료·안내중·예약일시중지
      apply_period: [r.apply_start_at, r.apply_end_at],
      use_period: [r.use_start_date, r.use_end_date],
      bookable_now: d ? d.usePsblYn === "Y" : r.bookable, // '신청 가능' 표시. 날짜별 빈 시간은 아님
      restrictions: restrictionNotes(htmlToText(d?.rsrcIntr), htmlToText(d?.atpn), r.description), // 요일·용도 제한
      free: d ? d.freeYn === "Y" : r.is_free,
      intro: htmlToText(d?.rsrcIntr).slice(0, 800) || r.description?.slice(0, 800) || null,
      caution: htmlToText(d?.atpn).slice(0, 200) || null,
      fee: r.fee,
      open_hours: r.open_hours,
      target: r.target,
      apply_method: r.apply_method,
      contact: r.contact,
      info_updated: d?.updYmd ?? r.data_date ?? r.synced_at,
      has_booking_link: Boolean(r.booking_url),
    };
  });
}

// ---------- find_open_slots (서울시 체육시설 시간대, 예시 데이터) ----------

type SlotInput = {
  date_from: string;
  date_to: string | null;
  sport: string;
  sigungu: string | null;
  time_from: string | null;
  time_to: string | null;
};
type SlotRow = {
  resource_id: string;
  place_key: string;
  free_count: number;
  total_count: number;
  slots: { date: string; start: string; end: string; status: string; kind: string }[];
};

// 빈 시간이 없을 때 넓혀 볼 비슷한 종목
const SIMILAR_SPORTS: Record<string, string> = {
  풋살: "축구|다목적",
  축구: "풋살|다목적|운동장",
  테니스: "피클볼|배드민턴",
  배드민턴: "체육관|탁구|피클볼",
  농구: "체육관|다목적",
  족구: "다목적|운동장",
  야구: "다목적|운동장",
  탁구: "체육관|배드민턴",
  배구: "체육관|다목적",
  체육관: "다목적|배드민턴|농구",
};
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s: string | null): s is string => !!s && /^\d{1,2}:\d{2}$/.test(s);
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const kstDate = (offset = 0) => new Date(Date.now() + 9 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const dateLabel = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`;
};
// 정규식으로 넘기므로 글자·숫자·'|'만 남긴다
const sportPattern = (s: string) => s.replace(/[^가-힣a-zA-Z0-9|]/g, "").replace(/(경기장|구장|장)$/, "") || null;

async function querySlots(q: { from: string; to: string; pattern: string | null; sigungu: string | null; tf: string | null; tt: string | null }) {
  const { data, error } = await serverSupabase.rpc("find_open_slots", {
    p_from: q.from,
    p_to: q.to,
    p_class: q.pattern,
    p_sigungu: q.sigungu,
    p_time_from: q.tf,
    p_time_to: q.tt,
    p_limit: 8,
  });
  if (error) throw error;
  return (data ?? []) as SlotRow[];
}

async function findOpenSlots(input: SlotInput, ctx: ToolContext) {
  const today = kstDate();
  const last = kstDate(13); // 예시 시간대는 오늘부터 14일치
  const from = isDate(input.date_from) && input.date_from >= today && input.date_from <= last ? input.date_from : today;
  const to = isDate(input.date_to) && input.date_to >= from ? (input.date_to > last ? last : input.date_to) : from;
  const sport = sportPattern(input.sport ?? "");
  const sigungu = input.sigungu?.trim() || null;
  const tf = isTime(input.time_from) ? input.time_from : null;
  const tt = isTime(input.time_to) ? input.time_to : null;
  const period = from === to ? dateLabel(from) : `${dateLabel(from)}~${dateLabel(to)}`;

  const base = { from, to, pattern: sport, sigungu, tf, tt };
  ctx.emit({ type: "status", text: `${sigungu ?? "서울"}에서 ${period} ${input.sport} 빈 시간 찾는 중` });
  let rows = await querySlots(base);
  let expanded: { kind: "area" | "date" | "sport"; description: string } | null = null;

  // 빈 시간이 없으면 딱 한 단계만 넓힌다: 구 → 서울 전체 / 하루 → 가까운 다른 날 / 기간 → 비슷한 종목
  if (!rows.some((r) => r.free_count > 0)) {
    let wider: typeof base | null = null;
    if (sigungu) {
      wider = { ...base, sigungu: null };
      expanded = { kind: "area", description: `${sigungu}에 빈 시간이 없어 서울 전체로 넓혀 찾았어요` };
    } else if (from === to) {
      const dow = new Date(`${from}T00:00:00Z`).getUTCDay();
      let other = dow === 6 ? addDays(from, 1) : dow === 0 ? addDays(from, -1) : addDays(from, 1);
      if (other < today || other > last) other = addDays(from, -1);
      wider = { ...base, from: other, to: other };
      expanded = { kind: "date", description: `${dateLabel(from)}에 빈 시간이 없어 ${dateLabel(other)}로 찾았어요` };
    } else if (sport && SIMILAR_SPORTS[sport]) {
      wider = { ...base, pattern: SIMILAR_SPORTS[sport] };
      expanded = { kind: "sport", description: `${input.sport} 빈 시간이 없어 비슷한 종목(${SIMILAR_SPORTS[sport].replaceAll("|", "·")})으로 찾았어요` };
    }
    if (wider) {
      ctx.emit({ type: "status", text: expanded!.description.replace("찾았어요", "찾는 중") });
      rows = await querySlots(wider);
    } else {
      expanded = null;
    }
  }

  const open = rows.filter((r) => r.free_count > 0);
  const resources = await loadResources(open.map((r) => r.resource_id), ctx);
  const byId = new Map(resources.map((r) => [r.id, r]));

  return {
    data_kind: "sample",
    note: "빈 시간은 내부 테스트용 예시 데이터다. 답변에 이 점을 한 번 밝히고, 실제 빈자리는 예약 페이지에서 확인하라고 안내할 것.",
    searched: { period, sport: input.sport, area: sigungu ?? "서울 전체", time: tf || tt ? `${tf ?? ""}~${tt ?? ""}` : "하루 전체" },
    expanded,
    full_places: rows.length - open.length, // 운영은 하지만 빈 시간이 하나도 없는 시설 수
    places: open.flatMap((row) => {
      const r = byId.get(row.resource_id);
      // 예시 시간대를 만든 뒤 예약마감·접수종료로 바뀐 서비스는 빈 시간을 보여 주지 않는다
      if (!r || (r.apply_status && r.apply_status !== "접수중")) return [];
      // 날짜별 빈 시간 (붙어 있는 칸은 합쳐서)
      const byDate: Record<string, string[]> = {};
      for (const s of row.slots) {
        if (s.status !== "available") continue;
        const key = s.date;
        const list = (byDate[key] ??= []);
        const end = s.end === "00:00" ? "24:00" : s.end;
        const prev = list.at(-1);
        if (prev && prev.endsWith(`–${s.start}`)) list[list.length - 1] = `${prev.split("–")[0]}–${end}`;
        else list.push(`${s.start}–${end}`);
      }
      const dates = Object.keys(byDate).sort();
      return [
        {
          id: r.id,
          place: row.place_key,
          name: r.name,
          sigungu: r.sigungu,
          address: r.address,
          fee: r.fee,
          apply_status: r.apply_status,
          open_hours: r.open_hours,
          free_slots: row.free_count,
          total_slots: row.total_count,
          first_free_date: dates[0] ?? null, // show_recommendations의 slot_date로 쓰기 좋은 날
          free_by_date: Object.fromEntries(dates.map((d) => [dateLabel(d), byDate[d]])),
        },
      ];
    }),
  };
}

// ---------- find_rental_items (모음터 대여 물품 전체, 내부 테스트용 가상 데이터) ----------

type BabyInput = { item: string; sigungu: string | null; question: string };
type BabyRow = {
  resource_id: string;
  depot_id: string;
  depot_name: string;
  depot_address: string;
  open_hours: string;
  item_type: string;
  item_name: string;
  available: number;
  total: number;
  next_due: string | null;
  rental_days: number;
  fee: string;
};

async function findBabyItems(input: BabyInput, ctx: ToolContext) {
  const word = (input.item ?? "").replace(/[^가-힣a-zA-Z0-9 ]/g, "").trim().slice(0, 30);
  const sigungu = input.sigungu?.trim() || null;
  ctx.emit({ type: "status", text: `${sigungu ?? "모음터"} 대여 물품에서 ${word} 찾는 중` });

  const { data, error } = await serverSupabase.rpc("baby_find", { p_item: word, p_sigungu: sigungu });
  if (error) throw error;
  const rows = (data ?? []) as BabyRow[];
  const available = rows.reduce((t, r) => t + r.available, 0);
  await loadResources(rows.map((r) => r.resource_id), ctx);

  // 찾았지만 없었던 수요: 개인정보와 연결하지 않고 질문·품목·지역만 남긴다
  serverSupabase
    .from("baby_demand_logs")
    .insert({
      question: (input.question ?? "").slice(0, 300),
      item_type: rows[0]?.item_type ?? null,
      item_word: word,
      area: sigungu ?? "광진구",
      matched: rows.length > 0,
      available,
    })
    .then(() => {});

  // 빌릴 수 없으면 답변 아래에 바로 가기 버튼
  if (available === 0) {
    const name = rows[0]?.item_name ?? word;
    ctx.emit({
      type: "actions",
      items: [
        ...(TRADE_ENABLED
          ? [{ label: `바꿈터에 '${name} 구해요' 글 쓰기`, href: `/trade/new?kind=wanted&category=baby&title=${encodeURIComponent(`${name} 구해요`)}` }]
          : []),
        { label: "쓰지 않는 물품 기부하기", href: "/gather/new/personal" },
      ],
    });
  }

  const { data: offered } = await serverSupabase.rpc("baby_find", { p_item: "", p_sigungu: sigungu });
  return {
    data_kind: "sample",
    note: "광진구 모음터 대여 물품의 내부 테스트용 가상 데이터(거점 이름은 가칭). 답변에 한 번 밝힐 것. 수량은 이 결과가 정확하니 예약 페이지에서 확인하라고 하지 말 것.",
    held: rows.length > 0, // 이 품목을 가진 거점이 있는지
    available_total: available,
    places: rows.map((r) => ({
      id: r.resource_id,
      depot: r.depot_name,
      address: r.depot_address,
      open_hours: r.open_hours,
      available: r.available,
      total: r.total,
      status: r.available > 0 ? `대여 가능 ${r.available}/${r.total}` : `재고 없음(0/${r.total})`,
      next_return: r.next_due,
      rental_days: r.rental_days,
      fee: r.fee,
    })),
    // 보유하지 않은 품목일 때 바꿔 물어볼 만한 품목
    offered_items: [...new Set(((offered ?? []) as BabyRow[]).map((r) => r.item_name))],
    alternatives_shown: available === 0 ? [...(TRADE_ENABLED ? ["바꿈터 '구해요' 글쓰기 버튼"] : []), "물품 기부 버튼"] : [],
  };
}

// ---------- show_recommendations ----------

async function showRecommendations(
  { items }: { items: { id: string; reason: string; tip: string | null; slot_date: string | null }[] },
  ctx: ToolContext,
) {
  const picked = items.slice(0, 5);
  const resources = await loadResources(
    picked.map((i) => i.id),
    ctx,
  );
  await loadEshareDetails(resources, ctx);

  const cards: Recommendation[] = picked.flatMap((item) => {
    const resource = ctx.resources.get(item.id);
    if (!resource) return [];
    const d = ctx.details.get(item.id);
    return [
      {
        resource,
        reason: item.reason,
        tip: item.tip,
        bookable: d ? d.usePsblYn === "Y" : resource.bookable,
        free: d ? d.freeYn === "Y" : resource.is_free,
        slotDate: item.slot_date && /^\d{4}-\d{2}-\d{2}$/.test(item.slot_date) ? item.slot_date : null,
      },
    ];
  });
  ctx.emit({ type: "cards", items: cards });
  return { shown: cards.length };
}

export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<unknown> {
  switch (name) {
    case "search_resources":
      return searchResources(input as SearchInput, ctx);
    case "get_resource_details":
      return getResourceDetails(input as { ids: string[] }, ctx);
    case "show_recommendations":
      return showRecommendations(input as Parameters<typeof showRecommendations>[0], ctx);
    case "find_open_slots":
      return findOpenSlots(input as SlotInput, ctx);
    case "find_rental_items":
    case "find_baby_items": // 예전 이름
      return findBabyItems(input as BabyInput, ctx);
    case "suggest_followups": {
      const questions = ((input as { questions: string[] }).questions ?? [])
        .map((q) => q.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 3);
      ctx.emit({ type: "followups", items: questions });
      return { shown: questions.length };
    }
    default:
      throw new Error(`알 수 없는 도구: ${name}`);
  }
}

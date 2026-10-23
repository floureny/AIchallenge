// AI 검색 도구: Claude가 호출하면 서버가 내부 DB·공유누리 상세 API에서 찾아 돌려준다 (서버 전용)
// 웹 검색은 쓰지 않는다. Claude는 여기서 돌려준 정보로만 답한다.
import type Anthropic from "@anthropic-ai/sdk";
import { categoryOf, SOURCE_LABEL } from "../categories";
import { fetchEshareDetails, htmlToText, type EshareDetail } from "../eshare";
import { serverSupabase } from "../server-guard";
import type { Category, Resource } from "../types";
import type { AskEvent, AskRequest, Recommendation } from "./types";

// 한 번의 질문 처리 동안 쓰는 상태
export type ToolContext = {
  location: AskRequest["location"];
  resources: Map<string, Resource>; // 검색으로 본 자원 (추천 카드용)
  details: Map<string, EshareDetail>; // 공유누리 실시간 상세 (자원 id 기준)
  emit: (event: AskEvent) => void;
};

const CATEGORY_VALUES: Category[] = ["parking", "meeting", "lecture", "sports", "culture", "goods", "education"];

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "search_resources",
    description:
      "서로서로 내부 DB(공유누리·공공데이터·민간 공유자원)에서 자원을 찾는다. 지역 우선 규칙이 내장되어 있다: " +
      "지역이 있으면 시군구 → 같은 시도까지만, 지역이 없고 near_me=true면 사용자 위치 반경 3→10→30→80km까지만 " +
      "결과가 5건 이상 모일 때까지 범위를 넓힌다. 지역도 위치도 없을 때만 전국에서 찾는다. 결과마다 어느 범위에서 찾았는지(scope)가 붙는다. " +
      "keyword는 자원 이름·주소에 들어갈 짧은 단어 하나가 가장 잘 맞는다(예: 풋살, 테니스, 세미나실). " +
      "결과가 0건일 때만 비슷한 다른 단어(예: 풋살 → 축구장)로 한 번 더 호출하라.",
    strict: true,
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
    strict: true,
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
    name: "show_recommendations",
    description:
      "최종 추천 자원을 사용자 화면에 예약 버튼이 있는 카드로 보여 준다. 답변 글을 쓰기 전에 한 번 호출한다. " +
      "추천 순서대로 1~5개. 알맞은 자원이 하나도 없으면 호출하지 않는다.",
    strict: true,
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
            },
            required: ["id", "reason", "tip"],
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

async function queryRegion(input: SearchInput, sido: string | null, sigungu: string | null) {
  let query = serverSupabase
    .from("resources")
    .select(COLUMNS)
    .order("bookable", { ascending: false, nullsFirst: false }) // 지금 신청할 수 있는 곳(서울시 접수중 등) 먼저
    .order("source", { ascending: false })
    .limit(40);
  if (input.category !== "all") query = query.eq("category", input.category);
  if (sido) query = query.eq("sido", sido);
  if (sigungu) query = query.ilike("sigungu", `%${clean(sigungu)}%`);
  for (const word of clean(input.keyword ?? "").split(/\s+/).filter(Boolean)) {
    query = query.or(`name.ilike.%${word}%,address.ilike.%${word}%,class_name.ilike.%${word}%`);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as Resource[];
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

  const what = [input.keyword, input.category !== "all" && categoryOf(input.category).label].filter(Boolean).join(" ");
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
  for (const r of items) ctx.resources.set(r.id, r);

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

// ---------- show_recommendations ----------

async function showRecommendations(
  { items }: { items: { id: string; reason: string; tip: string | null }[] },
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
    default:
      throw new Error(`알 수 없는 도구: ${name}`);
  }
}
